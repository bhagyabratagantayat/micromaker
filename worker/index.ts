/**
 * Cloudflare Worker backend for Apna Micro.
 * Keeps GROQ_API_KEY strictly server-side (Cloudflare Worker Secret / .dev.vars)
 * while enforcing Firebase ID token auth, exact-origin validation, and layered rate limits.
 */

import { FirebaseAuthError, verifyFirebaseIdToken, VerifyTokenOptions } from './firebaseAuth';

export interface KVNamespaceLike {
  get: (key: string, type?: 'text' | 'json') => Promise<unknown>;
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
}

export interface WorkerEnv {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  FIREBASE_PROJECT_ID?: string;
  ALLOWED_ORIGINS?: string;
  RATE_LIMIT_KV?: KVNamespaceLike;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

type GroqMode = 'generate' | 'convert' | 'combine' | 'condense';

interface GroqRequestBody {
  mode: GroqMode;
  questionText?: string;
  existingAnswer?: string;
  answers?: Array<{ title?: string; answer?: string; marks?: number }>;
  marks?: number;
  subject?: string;
  academicLevel?: string;
  targetWords?: number;
  maxLines?: number;
  columns?: number;
  regenerate?: boolean;
}

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_FIREBASE_PROJECT_ID = 'apnamicro';
const MAX_PAYLOAD_BYTES = 32 * 1024;
const GROQ_TIMEOUT_MS = 28_000;

const IP_WINDOW_SEC = 60;
const IP_MAX_REQUESTS = 40;
const UID_MINUTE_WINDOW_SEC = 60;
const UID_MINUTE_MAX_REQUESTS = 25;
const UID_DAILY_WINDOW_SEC = 86_400;
const UID_DAILY_MAX_REQUESTS = 200;

const l1Buckets = new Map<string, number[]>();

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1';
}

function buildExactAllowedOrigins(requestUrl: URL, env: WorkerEnv): Set<string> {
  const allowed = new Set<string>([requestUrl.origin]);

  if (env.ALLOWED_ORIGINS) {
    for (const raw of env.ALLOWED_ORIGINS.split(',')) {
      const candidate = raw.trim();
      if (!candidate || candidate.includes('*')) continue;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname))) {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore invalid origin entries cleanly
      }
    }
  }

  if (isLoopbackHostname(requestUrl.hostname)) {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
    allowed.add('http://localhost:8787');
    allowed.add('http://127.0.0.1:8787');
  }

  return allowed;
}

export function isOriginAllowed(
  origin: string | null,
  requestUrl: URL,
  env: WorkerEnv,
  options: { requireOrigin?: boolean } = {}
): boolean {
  const { requireOrigin = true } = options;
  if (!origin) return !requireOrigin;
  try {
    const parsed = new URL(origin);
    const allowed = buildExactAllowedOrigins(requestUrl, env);
    return allowed.has(parsed.origin);
  } catch {
    return false;
  }
}

function buildCorsHeaders(origin: string | null, allowed: boolean): Record<string, string> {
  if (!origin || !allowed) {
    return {
      'Cache-Control': 'no-store',
    };
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function checkL1Window(key: string, maxRequests: number, windowSec: number): {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
} {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const cutoff = now - windowMs;
  const existing = l1Buckets.get(key) || [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    const oldest = active[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    l1Buckets.set(key, active);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  active.push(now);
  l1Buckets.set(key, active);
  if (l1Buckets.size > 2000) {
    for (const [k, list] of l1Buckets.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) l1Buckets.delete(k);
      else l1Buckets.set(k, pruned);
    }
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxRequests - active.length),
  };
}

async function incrementSharedCounter(
  key: string,
  maxRequests: number,
  windowSec: number,
  env: WorkerEnv
): Promise<{ allowed: boolean; retryAfterSec: number; remaining: number }> {
  const l1 = checkL1Window(key, maxRequests, windowSec);
  if (!l1.allowed) return l1;

  const nowSec = Math.floor(Date.now() / 1000);
  const windowBucket = Math.floor(nowSec / windowSec);
  const bucketKey = `rl:v2:${key}:${windowBucket}`;
  const resetAtSec = (windowBucket + 1) * windowSec;
  const retryAfterSec = Math.max(1, resetAtSec - nowSec);

  if (env.RATE_LIMIT_KV) {
    try {
      const raw = await env.RATE_LIMIT_KV.get(bucketKey, 'text');
      const current = typeof raw === 'string' ? Number(raw) || 0 : 0;
      if (current >= maxRequests) {
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      const nextCount = current + 1;
      await env.RATE_LIMIT_KV.put(bucketKey, String(nextCount), {
        expirationTtl: Math.max(60, windowSec + 30),
      });
      return {
        allowed: true,
        retryAfterSec: 0,
        remaining: Math.max(0, Math.min(l1.remaining, maxRequests - nextCount)),
      };
    } catch {
      return l1;
    }
  }

  const edgeCache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  if (edgeCache) {
    try {
      const cacheReq = new Request(`https://rate-limit.apnamicro.internal/${encodeURIComponent(bucketKey)}`);
      const hit = await edgeCache.match(cacheReq);
      let current = 0;
      if (hit) {
        const parsed = (await hit.json()) as { count?: number };
        current = Number(parsed?.count) || 0;
      }
      if (current >= maxRequests) {
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      const nextCount = current + 1;
      await edgeCache.put(
        cacheReq,
        new Response(JSON.stringify({ count: nextCount }), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${retryAfterSec}`,
          },
        })
      );
      return {
        allowed: true,
        retryAfterSec: 0,
        remaining: Math.max(0, Math.min(l1.remaining, maxRequests - nextCount)),
      };
    } catch {
      return l1;
    }
  }

  return l1;
}

export async function checkLayeredRateLimit(
  uid: string,
  clientIp: string,
  env: WorkerEnv
): Promise<{ allowed: boolean; retryAfterSec: number; remaining: number; scope?: string }> {
  const ipCheck = await incrementSharedCounter(`ip:${clientIp}`, IP_MAX_REQUESTS, IP_WINDOW_SEC, env);
  if (!ipCheck.allowed) {
    return { ...ipCheck, scope: 'ip-minute' };
  }

  const userMinuteCheck = await incrementSharedCounter(
    `uid-m:${uid}`,
    UID_MINUTE_MAX_REQUESTS,
    UID_MINUTE_WINDOW_SEC,
    env
  );
  if (!userMinuteCheck.allowed) {
    return { ...userMinuteCheck, scope: 'user-minute' };
  }

  const userDailyCheck = await incrementSharedCounter(
    `uid-d:${uid}`,
    UID_DAILY_MAX_REQUESTS,
    UID_DAILY_WINDOW_SEC,
    env
  );
  if (!userDailyCheck.allowed) {
    return { ...userDailyCheck, scope: 'user-daily' };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.min(ipCheck.remaining, userMinuteCheck.remaining, userDailyCheck.remaining),
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function buildGroqPrompts(body: GroqRequestBody): { system: string; user: string; maxTokens: number } {
  const subject = sanitizeText(body.subject, 120) || 'Engineering / University Exam';
  const level = sanitizeText(body.academicLevel, 80) || 'University Degree Exam';
  const marks = clampNumber(body.marks, 1, 50, 8);
  const columns = clampNumber(body.columns, 1, 6, 4);
  const targetWords = clampNumber(body.targetWords, 40, 650, Math.min(420, Math.max(85, marks * 24)));
  const maxLines = clampNumber(body.maxLines, 6, 90, Math.min(44, Math.max(12, marks * 3)));

  const baseRules = [
    'You are an academic micro-notes generator for print-ready A4 multi-column exam sheets.',
    'Rules:',
    '- Return plain text only. No markdown (#, **, ```), no preamble, no sign-off.',
    '- NEVER write the literal word "Heading:". Format sections cleanly with numbered headings ("1. Definition") and lettered bullets ("a) ...").',
    '- Keep technically accurate definitions, formulas, equations, steps, and comparisons.',
    `- Strictly stay near ~${targetWords} words and <= ${maxLines} short lines for a ${columns}-column A4 sheet.`,
  ].join('\n');

  if (body.mode === 'convert') {
    const existingAnswer = sanitizeText(body.existingAnswer, 12_000);
    const questionText = sanitizeText(body.questionText, 2_000);
    return {
      system: baseRules,
      user: [
        `Convert and tighten this answer into compact micro-notes (~${targetWords} words, <= ${maxLines} short lines).`,
        `Subject: ${subject} | Marks: ${marks}`,
        questionText ? `Question: ${questionText}` : '',
        `Source Answer:\n${existingAnswer}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      maxTokens: 2800,
    };
  }

  if (body.mode === 'condense') {
    const existingAnswer = sanitizeText(body.existingAnswer, 12_000);
    const questionText = sanitizeText(body.questionText, 2_000);
    const microWords = clampNumber(body.targetWords, 45, 220, Math.min(160, Math.max(60, Math.round(targetWords * 0.65))));
    return {
      system: baseRules,
      user: [
        `Create ultra-compact A4 ${columns}-column micro notes (~${microWords} words, <= ${Math.max(10, Math.round(maxLines * 0.75))} lines).`,
        'Preserve every key keyword, formula, unit, and distinction in minimal words.',
        `Subject: ${subject} | Marks: ${marks}`,
        questionText ? `Question: ${questionText}` : '',
        `Content to compress:\n${existingAnswer}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      maxTokens: 2800,
    };
  }

  if (body.mode === 'combine') {
    const answers = Array.isArray(body.answers) ? body.answers.slice(0, 12) : [];
    const formattedList = answers
      .map((item, idx) => {
        const title = sanitizeText(item?.title, 180) || `Topic ${idx + 1}`;
        const ans = sanitizeText(item?.answer, 3_500);
        return ans ? `[${idx + 1}] ${title} (${clampNumber(item?.marks, 1, 50, marks)} Marks):\n${ans}` : '';
      })
      .filter(Boolean)
      .join('\n\n');

    return {
      system: baseRules,
      user: [
        `Synthesize these ${answers.length} related answers into ONE clean, non-redundant micro-note sheet (~${targetWords} words, <= ${maxLines} lines).`,
        `Subject: ${subject}`,
        formattedList,
      ].join('\n\n'),
      maxTokens: 3200,
    };
  }

  const questionText = sanitizeText(body.questionText, 3_000);
  const existingAnswer = sanitizeText(body.existingAnswer, 4_000);
  const regenHint = body.regenerate
    ? 'Regenerate a clearer, tighter, strictly exam-accurate version within the word limit.'
    : '';

  return {
    system: baseRules,
    user: [
      `Write a concise, exam-accurate answer strictly sized for ${marks} marks (~${targetWords} words max, <= ${maxLines} short lines).`,
      `Subject: ${subject} | Level: ${level}`,
      regenHint,
      `Question:\n${questionText}`,
      existingAnswer ? `Previous draft (tighten and improve precision):\n${existingAnswer}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    maxTokens: 3200,
  };
}

function cleanGeneratedOutput(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .trim();
}

export interface HandleGroqDeps {
  verifyToken?: (token: string, options: VerifyTokenOptions) => Promise<{ uid: string }>;
  tokenVerifyOptions?: Partial<VerifyTokenOptions>;
  fetchImpl?: typeof fetch;
}

export async function handleGroqRequest(
  request: Request,
  env: WorkerEnv,
  deps: HandleGroqDeps = {}
): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const isHealthGet = url.pathname === '/api/ai/health' && request.method === 'GET';
  const originOk = isOriginAllowed(origin, url, env, {
    requireOrigin: !isHealthGet,
  });
  const cors = buildCorsHeaders(origin, originOk);

  if (request.method === 'OPTIONS') {
    if (!originOk) return jsonResponse({ error: 'Origin not allowed.' }, 403, cors);
    return new Response(null, { status: 204, headers: cors });
  }

  if (!originOk) {
    return jsonResponse({ error: 'Request origin missing or not allowed.' }, 403, cors);
  }

  const model = (env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();

  if (isHealthGet) {
    return jsonResponse(
      {
        ok: Boolean(env.GROQ_API_KEY),
        requiresAuth: true,
        provider: 'platform-groq',
        model,
      },
      200,
      cors
    );
  }

  if (url.pathname !== '/api/ai/groq') {
    return jsonResponse({ error: 'Not found.' }, 404, cors);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, cors);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearerToken) {
    return jsonResponse(
      { error: 'Authentication required. Please sign in with Firebase to use Platform AI.' },
      401,
      {
        ...cors,
        'WWW-Authenticate': 'Bearer realm="apnamicro"',
      }
    );
  }

  const projectId = (env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
  let uid: string;
  try {
    const verifier = deps.verifyToken || verifyFirebaseIdToken;
    const verified = await verifier(bearerToken, {
      projectId,
      ...deps.tokenVerifyOptions,
    });
    uid = verified.uid;
  } catch (err) {
    const authErr = err instanceof FirebaseAuthError ? err : null;
    const status = authErr?.status || 401;
    return jsonResponse(
      {
        error:
          status === 503
            ? 'Authentication verification service temporarily unavailable.'
            : authErr?.message || 'Invalid or expired authentication token.',
      },
      status,
      status === 401
        ? {
            ...cors,
            'WWW-Authenticate': 'Bearer realm="apnamicro", error="invalid_token"',
          }
        : cors
    );
  }

  const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415, cors);
  }

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader && Number(contentLengthHeader) > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: `Request exceeds ${Math.round(MAX_PAYLOAD_BYTES / 1024)} KB limit.` }, 413, cors);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: `Request payload exceeds ${Math.round(MAX_PAYLOAD_BYTES / 1024)} KB limit.` }, 413, cors);
  }

  let parsed: GroqRequestBody;
  try {
    parsed = JSON.parse(rawBody) as GroqRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, cors);
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.mode) {
    return jsonResponse({ error: 'Missing required field: mode.' }, 400, cors);
  }

  const validModes: GroqMode[] = ['generate', 'convert', 'combine', 'condense'];
  if (!validModes.includes(parsed.mode)) {
    return jsonResponse({ error: 'Unsupported AI mode.' }, 400, cors);
  }

  if (!env.GROQ_API_KEY) {
    return jsonResponse(
      { error: 'Platform Groq API is not configured on this server.' },
      503,
      cors
    );
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local-client';
  const rate = await checkLayeredRateLimit(uid, clientIp, env);
  if (!rate.allowed) {
    return jsonResponse(
      {
        error: `Rate limit exceeded (${rate.scope || 'limit'}). Please wait ${rate.retryAfterSec}s before trying again.`,
        retryAfterSec: rate.retryAfterSec,
      },
      429,
      {
        ...cors,
        'Retry-After': String(rate.retryAfterSec),
      }
    );
  }

  if (parsed.mode === 'generate' && !sanitizeText(parsed.questionText, 3_000)) {
    return jsonResponse({ error: 'Question text is required.' }, 400, cors);
  }
  if ((parsed.mode === 'convert' || parsed.mode === 'condense') && !sanitizeText(parsed.existingAnswer, 12_000)) {
    return jsonResponse({ error: 'Existing answer text is required.' }, 400, cors);
  }
  if (parsed.mode === 'combine') {
    const validAnswers = Array.isArray(parsed.answers)
      ? parsed.answers.filter((a) => typeof a?.answer === 'string' && a.answer.trim().length > 0)
      : [];
    if (validAnswers.length < 2) {
      return jsonResponse({ error: 'At least two answers with text are required to combine.' }, 400, cors);
    }
  }

  const prompt = buildGroqPrompts(parsed);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);
  const fetchFn = deps.fetchImpl || fetch;

  try {
    const upstream = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: prompt.maxTokens,
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      }),
    });

    if (!upstream.ok) {
      if (upstream.status === 429) {
        const retrySec = Math.max(2, Math.min(45, Number(upstream.headers.get('Retry-After')) || 6));
        return jsonResponse(
          {
            error: `AI rate limit reached. Retrying in ${retrySec}s.`,
            retryAfterSec: retrySec,
          },
          429,
          {
            ...cors,
            'Retry-After': String(retrySec),
          }
        );
      }
      if (upstream.status === 401 || upstream.status === 403) {
        return jsonResponse(
          { error: 'Platform AI key was rejected by upstream provider.' },
          502,
          cors
        );
      }
      return jsonResponse(
        { error: `AI provider returned status ${upstream.status}.` },
        502,
        cors
      );
    }

    const payload = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
    };
    const rawText = payload?.choices?.[0]?.message?.content || '';
    const text = cleanGeneratedOutput(rawText);
    if (!text) {
      return jsonResponse({ error: 'AI provider returned an empty response.' }, 502, cors);
    }

    return jsonResponse(
      {
        ok: true,
        text,
        provider: 'platform-groq',
        model: payload?.model || model,
        remainingRequests: rate.remaining,
      },
      200,
      {
        ...cors,
        'X-RateLimit-Remaining': String(rate.remaining),
      }
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      { error: isAbort ? 'AI request timed out. Please try again.' : 'Failed to reach AI service.' },
      504,
      cors
    );
  } finally {
    clearTimeout(timeout);
  }
}

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://apis.google.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://www.googleapis.com https://firebase.googleapis.com https://*.firebaseio.com https://cdn.jsdelivr.net https://tessdata.projectnaptha.com https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com http://127.0.0.1:11434 http://localhost:11434",
  "frame-src 'self' https://apnamicro.firebaseapp.com https://accounts.google.com blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export async function serveAssetWithSecurityHeaders(request: Request, env: WorkerEnv): Promise<Response> {
  const upstream = await env.ASSETS.fetch(request);
  const headers = new Headers(upstream.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const contentType = (headers.get('Content-Type') || '').toLowerCase();
  if (contentType.includes('text/html') || !contentType) {
    headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  }

  const pathname = new URL(request.url).pathname;
  if (
    pathname === '/editor' ||
    pathname.startsWith('/editor/') ||
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/register' ||
    pathname.startsWith('/register/')
  ) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/ai/')) {
      return handleGroqRequest(request, env);
    }
    return serveAssetWithSecurityHeaders(request, env);
  },
};

export default worker;
