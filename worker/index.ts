/**
 * Cloudflare Worker backend for Apna Micro.
 * Keeps GROQ_API_KEY strictly server-side (Cloudflare Secret / .dev.vars)
 * while serving static Next.js export assets from ./out via env.ASSETS.
 */

export interface WorkerEnv {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  ALLOWED_ORIGINS?: string;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

type GroqMode = 'health' | 'generate' | 'convert' | 'combine' | 'condense';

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
const MAX_PAYLOAD_BYTES = 32 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 70;
const GROQ_TIMEOUT_MS = 28_000;

const ipBuckets = new Map<string, number[]>();

function isOriginAllowed(origin: string | null, requestUrl: URL, env: WorkerEnv): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.origin === requestUrl.origin) return true;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (host.endsWith('.workers.dev') || host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
      return true;
    }
    if (env.ALLOWED_ORIGINS) {
      const extras = env.ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (extras.includes(origin) || extras.includes(host)) return true;
    }
    return false;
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
      ...extraHeaders,
    },
  });
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = ipBuckets.get(clientKey) || [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = active[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    ipBuckets.set(clientKey, active);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  active.push(now);
  ipBuckets.set(clientKey, active);
  if (ipBuckets.size > 2000) {
    for (const [k, list] of ipBuckets.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) ipBuckets.delete(k);
      else ipBuckets.set(k, pruned);
    }
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - active.length),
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

async function handleGroqRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const originOk = isOriginAllowed(origin, url, env);
  const cors = buildCorsHeaders(origin, originOk);

  if (request.method === 'OPTIONS') {
    if (!originOk) return jsonResponse({ error: 'Origin not allowed.' }, 403, cors);
    return new Response(null, { status: 204, headers: cors });
  }

  if (!originOk) {
    return jsonResponse({ error: 'Cross-origin request blocked.' }, 403, cors);
  }

  const model = (env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();

  if (url.pathname === '/api/ai/health' && request.method === 'GET') {
    return jsonResponse(
      {
        ok: Boolean(env.GROQ_API_KEY),
        provider: 'platform-groq',
        model,
      },
      200,
      cors
    );
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, cors);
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

  const validModes: GroqMode[] = ['health', 'generate', 'convert', 'combine', 'condense'];
  if (!validModes.includes(parsed.mode)) {
    return jsonResponse({ error: 'Unsupported AI mode.' }, 400, cors);
  }

  if (parsed.mode === 'health') {
    return jsonResponse(
      {
        ok: Boolean(env.GROQ_API_KEY),
        provider: 'platform-groq',
        model,
      },
      200,
      cors
    );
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
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    return jsonResponse(
      {
        error: `Too many AI requests. Please wait ${rate.retryAfterSec}s before trying again.`,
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

  try {
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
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

const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/ai/groq' || url.pathname === '/api/ai/health') {
      return handleGroqRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;
