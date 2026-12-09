'use client';

import { getFirebaseApp } from '@/lib/firebase/config';
import { formatRawAnswerForNotes } from '@/lib/import/parser';
import { computeColumnSpaceBudget, paginateProject } from '@/lib/layout/paginator';
import { getByokSecrets } from '@/lib/storage/indexedDbRepo';
import { AppSettings, Project, QAEntry } from '@/types/micro-notes';

export class AiRateLimitError extends Error {
  retryAfterSec: number;
  constructor(message: string, retryAfterSec = 6) {
    super(message);
    this.name = 'AiRateLimitError';
    this.retryAfterSec = retryAfterSec;
  }
}

export interface ClientAiResult {
  mode: 'generate' | 'convert' | 'combine' | 'condense';
  provider: string;
  usedExternalLLM: boolean;
  answerFormatted: string;
  diagramSuggestion?: {
    suggested: boolean;
    title: string;
    description: string;
  };
  needsReview: boolean;
  reviewNote: string;
  stats?: {
    sourceCount?: number;
    commonPointsCount?: number;
    uniquePointsMerged?: number;
    duplicatesRemoved?: number;
  };
}

const MARKS_GUIDANCE: Record<number, string> = {
  2: '2 marks (Very concise 60-90 words: direct definition, key formula if standard, 2-3 bullet points).',
  4: '4 marks (Concise explanation 120-160 words: 1. Definition/Introduction, 2. Key Principle/Points, 3. Applications).',
  6: '6 marks (Structured 180-240 words: 1. Introduction, 2. Working Principle, 3. Main Points/Components, 4. Advantages, 5. Applications, 6. Conclusion).',
  8: '8 marks (Detailed exam answer 260-340 words: 1. Introduction, 2. Principle/Concept, 3. Main Components/Architecture, 4. Working Operation, 5. Advantages & Limitations, 6. Applications, 7. Conclusion).',
  16: '16 marks (Comprehensive exam answer 480-650 words: 1. Introduction, 2. Core Principle/Theory, 3. Architecture/Components, 4. Detailed Working Step-by-Step, 5. Key Characteristics/Comparison, 6. Advantages, 7. Limitations, 8. Applications, 9. Conclusion).',
};

function getMarksGuide(marks: number): string {
  const keys = [2, 4, 6, 8, 16];
  const closest = keys.reduce((prev, curr) => (Math.abs(curr - marks) < Math.abs(prev - marks) ? curr : prev));
  return MARKS_GUIDANCE[closest];
}

function formatHttpError(provider: string, status: number, body: string): Error {
  if (status === 401 || status === 403) {
    return new Error(`${provider} authentication failed (${status}): verify your BYOK API key.`);
  }
  if (status === 429) {
    return new Error(`${provider} rate limit or quota exceeded (429). Please retry shortly.`);
  }
  return new Error(`${provider} API error (${status}): ${body.slice(0, 160)}`);
}

function getAiProxyBase(): string {
  const configured = process.env.NEXT_PUBLIC_AI_PROXY_URL?.trim() || '';
  return configured.replace(/\/+$/, '');
}

interface PlatformGroqPayload {
  mode: 'generate' | 'convert' | 'combine' | 'condense';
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

async function getRequiredFirebaseIdToken(): Promise<string | null> {
  try {
    const { getFirebaseAuth } = await import('@/lib/firebase/config');
    const user = getFirebaseAuth().currentUser;
    if (!user) return null;
    const token = await user.getIdToken();
    return token || null;
  } catch {
    return null;
  }
}

async function callPlatformGroq(payload: PlatformGroqPayload): Promise<{
  ok: boolean;
  provider: string;
  text: string;
  error?: string;
  retryAfterSec?: number;
  hardError?: boolean;
}> {
  const endpoint = `${getAiProxyBase()}/api/ai/groq`;
  try {
    const idToken = await getRequiredFirebaseIdToken();
    if (!idToken) {
      return {
        ok: false,
        provider: 'platform-groq',
        text: '',
        hardError: false,
        error: 'Sign in with your Firebase account to use Platform AI, or configure an optional BYOK key in Settings.',
      };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        provider: 'platform-groq',
        text: '',
        hardError: false,
        error: 'Platform AI server endpoint unavailable on static hosting.',
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      text?: string;
      model?: string;
      error?: string;
      retryAfterSec?: number;
    };

    if (!res.ok || !data.ok || !data.text) {
      const hardError =
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403 ||
        res.status === 413 ||
        res.status === 415 ||
        res.status === 429;
      const retrySec =
        res.status === 429
          ? Number(data.retryAfterSec || res.headers.get('Retry-After') || 6)
          : undefined;
      return {
        ok: false,
        provider: 'platform-groq',
        text: '',
        hardError,
        retryAfterSec: retrySec,
        error: data.error || `Platform AI returned status ${res.status}.`,
      };
    }

    return {
      ok: true,
      provider: `groq:${data.model || 'openai/gpt-oss-120b'}`,
      text: data.text.trim(),
    };
  } catch {
    return {
      ok: false,
      provider: 'platform-groq',
      text: '',
      hardError: false,
      error: 'Could not connect to Platform AI server.',
    };
  }
}

async function callClientLLM(
  systemPrompt: string,
  userPrompt: string,
  settings: AppSettings,
  groqPayload?: PlatformGroqPayload
): Promise<{ ok: boolean; provider: string; text: string; error?: string; retryAfterSec?: number }> {
  const secrets = getByokSecrets();
  const preferred = settings.aiProvider || 'auto';

  if (preferred === 'auto' || preferred === 'platform-groq') {
    const platformRes = await callPlatformGroq(
      groqPayload || {
        mode: 'generate',
        questionText: userPrompt,
      }
    );
    if (platformRes.ok) return platformRes;
    if (preferred === 'platform-groq' || platformRes.hardError) {
      return platformRes;
    }
    const hasByok = Boolean(
      secrets.geminiApiKey || secrets.openaiApiKey || secrets.anthropicApiKey
    );
    if (!hasByok) {
      return platformRes;
    }
  }

  const tryFirebaseAiLogic = async () => {
    try {
      const { getAI, getGenerativeModel, GoogleAIBackend } = await import('firebase/ai');
      const ai = getAI(getFirebaseApp(), { backend: new GoogleAIBackend() });
      const modelName = settings.aiModel || 'gemini-2.5-flash';
      const model = getGenerativeModel(ai, {
        model: modelName,
        systemInstruction: systemPrompt,
      });
      const result = await model.generateContent(userPrompt);
      const text = result.response.text().trim();
      return { ok: Boolean(text), provider: `firebase-ai:${modelName}`, text };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Firebase AI Logic (Spark Gemini Developer API) unavailable: ${msg}. Enable Gemini Developer API in Firebase Console or enter your own BYOK key in Settings.`
      );
    }
  };

  const tryGeminiByok = async () => {
    if (!secrets.geminiApiKey) return null;
    const model = settings.aiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(secrets.geminiApiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 2048 },
      }),
    });
    if (!res.ok) throw formatHttpError('Gemini', res.status, await res.text());
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
    return { ok: Boolean(text), provider: `gemini-byok:${model}`, text };
  };

  const tryOpenAIByok = async () => {
    if (!secrets.openaiApiKey) return null;
    const model = settings.aiModel || 'gpt-4o-mini';
    const base = (secrets.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secrets.openaiApiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw formatHttpError('OpenAI', res.status, await res.text());
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    return { ok: Boolean(text), provider: `openai-byok:${model}`, text };
  };

  const tryAnthropicByok = async () => {
    if (!secrets.anthropicApiKey) return null;
    const model = settings.aiModel || 'claude-3-5-sonnet-latest';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secrets.anthropicApiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.25,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) throw formatHttpError('Anthropic', res.status, await res.text());
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    const text = data.content?.map((c) => c.text ?? '').join('').trim() ?? '';
    return { ok: Boolean(text), provider: `anthropic-byok:${model}`, text };
  };

  const tryOllamaLocal = async () => {
    if (preferred !== 'ollama' && !secrets.ollamaBaseUrl) return null;
    const model = settings.aiModel || 'llama3.1';
    const base = (secrets.ollamaBaseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw formatHttpError('Ollama', res.status, await res.text());
    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content?.trim() ?? '';
    return { ok: Boolean(text), provider: `ollama:${model}`, text };
  };

  const runners =
    preferred === 'firebase-ai'
      ? [tryFirebaseAiLogic]
      : preferred === 'gemini'
        ? [tryGeminiByok]
        : preferred === 'openai'
          ? [tryOpenAIByok]
          : preferred === 'anthropic'
            ? [tryAnthropicByok]
            : preferred === 'ollama'
              ? [tryOllamaLocal]
              : [tryGeminiByok, tryOpenAIByok, tryAnthropicByok, tryOllamaLocal];

  const errors: string[] = [];
  for (const run of runners) {
    try {
      const out = await run();
      if (out && out.ok) return out;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  return {
    ok: false,
    provider: 'none',
    text: '',
    error:
      errors[0] ||
      'No AI API key configured in browser Settings (BYOK) and Firebase AI Logic is not selected. Add a BYOK key in Settings or write/combine answers using the offline editor.',
  };
}

export async function testClientAiConnection(settings: AppSettings): Promise<{
  ok: boolean;
  provider: string;
  latencyMs: number;
  message: string;
}> {
  const start = Date.now();
  const preferred = settings.aiProvider || 'auto';
  if (preferred === 'auto' || preferred === 'platform-groq') {
    try {
      const res = await fetch(`${getAiProxyBase()}/api/ai/health`);
      const latencyMs = Date.now() - start;
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = (await res.json()) as { ok?: boolean; model?: string };
        if (data.ok) {
          return {
            ok: true,
            provider: `groq:${data.model || 'openai/gpt-oss-120b'}`,
            latencyMs,
            message: `Platform AI ready (${data.model || 'openai/gpt-oss-120b'}, ${latencyMs} ms).`,
          };
        }
      }
    } catch {
      // Fall through to check BYOK / specific error
    }
  }

  const res = await callClientLLM('Reply with the single word OK.', 'Connection test: reply OK.', settings);
  const latencyMs = Date.now() - start;
  if (!res.ok) {
    return {
      ok: false,
      provider: res.provider,
      latencyMs,
      message: res.error || 'No AI provider configured.',
    };
  }
  return {
    ok: true,
    provider: res.provider,
    latencyMs,
    message: `Connected cleanly to ${res.provider} (${latencyMs} ms).`,
  };
}

export async function generateClientAiAnswer(input: {
  questionText: string;
  marks: number;
  subject?: string;
  academicLevel?: string;
  existingAnswer?: string;
  regenerate?: boolean;
  settings: AppSettings;
  project?: Project;
  entry?: QAEntry;
}): Promise<ClientAiResult> {
  if (!input.questionText.trim()) {
    throw new Error('Question text cannot be empty.');
  }
  const spaceGuide =
    input.project && input.entry
      ? computeColumnSpaceBudget(input.project, input.entry.id)
      : null;

  const systemPrompt = [
    'You are an academic micro-notes specialist creating compact, accurate examination answers.',
    '1. Never invent textbook citations, page numbers, authors, or unverified formulas.',
    '2. Use clean numbered headings (e.g., "1. Introduction") and lettered subpoints ("a) ...").',
    '3. Keep terminology technically exact, concise, and ready for multi-column A4 printing.',
    '4. If a standard diagram helps, append [DIAGRAM_SUGGESTION]: <title> | <description>.',
    spaceGuide
      ? `5. Target around ${spaceGuide.wordBudget} words (max ~${spaceGuide.maxLines} lines in a ${input.project?.pageSettings.columns}-column layout).`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    input.subject ? `Subject: ${input.subject}` : '',
    `Target Marks: ${getMarksGuide(input.marks)}`,
    input.regenerate ? 'Instruction: Regenerate a sharper, more exam-ready answer.' : '',
    `Question: ${input.questionText}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const llm = await callClientLLM(systemPrompt, userPrompt, input.settings, {
    mode: 'generate',
    questionText: input.questionText,
    existingAnswer: input.existingAnswer,
    marks: input.marks,
    subject: input.subject,
    academicLevel: input.academicLevel,
    targetWords: spaceGuide?.wordBudget,
    maxLines: spaceGuide?.maxLines,
    columns: input.project?.pageSettings.columns || input.settings.defaultColumns,
    regenerate: input.regenerate,
  });
  if (!llm.ok) {
    if (llm.retryAfterSec) {
      throw new AiRateLimitError(llm.error || 'Rate limit reached.', llm.retryAfterSec);
    }
    throw new Error(llm.error || 'AI generation failed.');
  }

  let body = llm.text;
  let diagramSuggestion: ClientAiResult['diagramSuggestion'];
  const diagMatch = body.match(/\[DIAGRAM_SUGGESTION\]\s*:\s*(.+)$/im);
  if (diagMatch) {
    body = body.replace(diagMatch[0], '').trim();
    const [title, desc] = diagMatch[1].split('|').map((s) => s.trim());
    diagramSuggestion = {
      suggested: true,
      title: title || 'Recommended Diagram',
      description: desc || 'Conceptual diagram',
    };
  }

  const formatted = formatRawAnswerForNotes(body);
  // Check if output fits in current column budget
  let reviewNote = `Generated via ${llm.provider}. Verify equations and key terms before printing.`;
  if (input.project && input.entry) {
    const simulated: Project = {
      ...input.project,
      entries: (input.project.entries || []).map((e) =>
        e.id === input.entry!.id ? { ...e, answerFormatted: formatted } : e
      ),
    };
    const lay = paginateProject(simulated);
    if (lay.overflowWarnings.some((w) => w.entryId === input.entry!.id)) {
      reviewNote += ' Note: answer exceeds single-column height; switch to Multi-Page or trim a few lines.';
    }
  }

  return {
    mode: 'generate',
    provider: llm.provider,
    usedExternalLLM: true,
    answerFormatted: formatted,
    diagramSuggestion,
    needsReview: true,
    reviewNote,
  };
}

export async function convertAnswerClient(input: {
  questionText: string;
  existingAnswer: string;
  marks: number;
  settings: AppSettings;
}): Promise<ClientAiResult> {
  const preferred = input.settings.aiProvider || 'auto';
  const secrets = getByokSecrets();
  const hasProvider =
    preferred === 'auto' ||
    preferred === 'platform-groq' ||
    preferred === 'firebase-ai' ||
    Boolean(secrets.geminiApiKey || secrets.openaiApiKey || secrets.anthropicApiKey);

  if (hasProvider) {
    try {
      const llm = await callClientLLM(
        'Convert the existing answer into structured exam Micro Notes using numbered headings and lettered subpoints while preserving ALL facts and formulas.',
        `Question (${input.marks} Marks): ${input.questionText}\n\nSource:\n${input.existingAnswer}`,
        input.settings,
        {
          mode: 'convert',
          questionText: input.questionText,
          existingAnswer: input.existingAnswer,
          marks: input.marks,
          columns: input.settings.defaultColumns,
        }
      );
      if (llm.ok) {
        return {
          mode: 'convert',
          provider: llm.provider,
          usedExternalLLM: true,
          answerFormatted: formatRawAnswerForNotes(llm.text),
          needsReview: false,
          reviewNote: `Formatted via ${llm.provider} preserving user source content.`,
        };
      }
    } catch {
      // Fall back to deterministic offline structurer below
    }
  }

  const cleaned = formatRawAnswerForNotes(input.existingAnswer);
  const lines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  const hasHeadings = lines.some((l) => /^\d{1,2}\.\s+[A-Za-z]/.test(l));
  let structured = cleaned;
  if (!hasHeadings) {
    const sentences = cleaned
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 2) {
      structured = [
        '1. Introduction',
        sentences.slice(0, 2).join(' '),
        '2. Key Points',
        ...sentences.slice(2).map((p, idx) => `${String.fromCharCode(97 + (idx % 26))}) ${p}`),
      ].join('\n');
    }
  }

  return {
    mode: 'convert',
    provider: 'offline-deterministic-structurer',
    usedExternalLLM: false,
    answerFormatted: structured,
    needsReview: false,
    reviewNote: 'Formatted offline from your source text without altering terminology or formulas.',
  };
}

function normalizeToken(w: string): string {
  const map: Record<string, string> = {
    eb: 'backemf',
    emf: 'backemf',
    acts: 'operat',
    operating: 'operat',
    operates: 'operat',
    exceeds: 'greater',
    trains: 'locomot',
    locomotives: 'locomot',
    mains: 'suppli',
    supply: 'suppli',
    terminal: 'suppli',
    kinetic: 'mechan',
    mechanical: 'mechan',
    electrical: 'electr',
    energy: 'power',
  };
  let t = w.toLowerCase();
  if (map[t]) return map[t];
  if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 4 && t.endsWith('ies')) t = t.slice(0, -3) + 'y';
  else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
  else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
  return map[t] || t;
}

function tokenizeSentence(text: string): Set<string> {
  const stop = new Set([
    'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'are', 'for', 'with', 'on', 'by', 'as', 'that', 'this',
    'it', 'be', 'when', 'than', 'into', 'from', 'include', 'includes', 'during', 'method', 'where',
  ]);
  const tokens = text
    .toLowerCase()
    .replace(/back\s+emf/g, 'backemf')
    .replace(/[^a-z0-9_+=/*^-]+/g, ' ')
    .split(/\s+/)
    .map(normalizeToken)
    .filter((w) => w.length > 2 && !stop.has(w));
  return new Set(tokens);
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  const jaccard = union === 0 ? 0 : inter / union;
  const overlap = inter / Math.min(a.size, b.size);
  return Math.max(jaccard, 0.5 * jaccard + 0.5 * overlap);
}

export async function combineAnswersClient(input: {
  questionText: string;
  answers: string[];
  marks: number;
  settings: AppSettings;
}): Promise<ClientAiResult> {
  const validAnswers = input.answers.map((a) => a.trim()).filter(Boolean);
  if (validAnswers.length < 2) {
    throw new Error('Provide at least 2 non-empty answers to combine.');
  }

  const preferred = input.settings.aiProvider || 'auto';
  const secrets = getByokSecrets();
  const hasProvider =
    preferred === 'auto' ||
    preferred === 'platform-groq' ||
    preferred === 'firebase-ai' ||
    Boolean(secrets.geminiApiKey || secrets.openaiApiKey || secrets.anthropicApiKey);

  if (hasProvider) {
    try {
      const block = validAnswers.map((a, i) => `--- SOURCE ${i + 1} ---\n${a}`).join('\n\n');
      const llm = await callClientLLM(
        'Synthesize multiple student answers to ONE exam question into a single deduplicated Micro Notes answer with numbered headings and lettered subpoints. Never invent facts not in the sources.',
        `Question (${input.marks} Marks): ${input.questionText}\n\n${block}`,
        input.settings,
        {
          mode: 'combine',
          questionText: input.questionText,
          marks: input.marks,
          columns: input.settings.defaultColumns,
          answers: validAnswers.map((ans, idx) => ({
            title: `Source ${idx + 1}`,
            answer: ans,
            marks: input.marks,
          })),
        }
      );
      if (llm.ok) {
        return {
          mode: 'combine',
          provider: llm.provider,
          usedExternalLLM: true,
          answerFormatted: formatRawAnswerForNotes(llm.text),
          needsReview: false,
          reviewNote: `Synthesized ${validAnswers.length} answers via ${llm.provider}.`,
          stats: { sourceCount: validAnswers.length },
        };
      }
    } catch {
      // Fall back to deterministic offline combiner
    }
  }

  type Unit = { text: string; tokens: Set<string>; bucket: string; src: number };
  const units: Unit[] = [];
  const classify = (s: string, h: string) => {
    const c = `${h} ${s}`.toLowerCase();
    if (/\b(conclusion|summary)\b/.test(c)) return 'Conclusion';
    if (/\b(advantages?|benefits?|merits?|efficiency|saves?)\b/.test(c)) return 'Advantages';
    if (/\b(disadvantages?|limitations?|drawbacks?|demerits?)\b/.test(c)) return 'Disadvantages & Limitations';
    if (/\b(applications?|used in|examples?|elevators|trains|vehicles)\b/.test(c)) return 'Applications & Use Cases';
    if (/\b(components?|parts?|architecture|layers?|modules?)\b/.test(c)) return 'Components & Architecture';
    if (/\b(formula|equation|principle|=|∝|law|theorem)\b/.test(c)) return 'Principle & Formulas';
    if (/\b(working|operation|steps?|process|flow)\b/.test(c)) return 'Working & Process';
    return 'Introduction & Definition';
  };

  validAnswers.forEach((ans, src) => {
    let heading = '';
    for (const rawLine of formatRawAnswerForNotes(ans).split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^(\d{1,2}\.\s+|#{1,3}\s+)/.test(line) && line.length < 70 && !/[.!?]$/.test(line)) {
        heading = line.replace(/^(\d{1,2}\.\s+|#{1,3}\s+)/, '');
        continue;
      }
      const clean = line.replace(/^([a-z]\)|[-•*]|\d+[.)])\s+/i, '').trim();
      for (const s of clean.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((x) => x.trim()).filter((x) => x.length > 8)) {
        units.push({ text: s, tokens: tokenizeSentence(s), bucket: classify(s, heading), src });
      }
    }
  });

  const accepted: Array<Unit & { support: number }> = [];
  let duplicatesRemoved = 0;
  for (const u of units) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < accepted.length; i++) {
      const sc = similarity(u.tokens, accepted[i].tokens);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestScore >= 0.45) {
      duplicatesRemoved++;
      if (accepted[bestIdx].src !== u.src) accepted[bestIdx].support++;
      if (u.text.length > accepted[bestIdx].text.length + 12) {
        accepted[bestIdx].text = u.text;
        accepted[bestIdx].tokens = u.tokens;
      }
    } else {
      accepted.push({ ...u, support: 1 });
    }
  }

  const order = [
    'Introduction & Definition',
    'Principle & Formulas',
    'Components & Architecture',
    'Working & Process',
    'Advantages',
    'Disadvantages & Limitations',
    'Applications & Use Cases',
    'Conclusion',
  ];
  const out: string[] = [];
  let sec = 1;
  for (const b of order) {
    const items = accepted.filter((x) => x.bucket === b);
    if (!items.length) continue;
    out.push(`${sec++}. ${b}`);
    if (b === 'Introduction & Definition' || b === 'Conclusion') {
      out.push(items.map((i) => i.text).join(' '));
    } else {
      items.forEach((it, idx) => out.push(`${String.fromCharCode(97 + (idx % 26))}) ${it.text}`));
    }
  }

  return {
    mode: 'combine',
    provider: 'offline-deterministic-combiner',
    usedExternalLLM: false,
    answerFormatted: out.join('\n'),
    needsReview: false,
    reviewNote: `Combined ${validAnswers.length} answers offline (${duplicatesRemoved} duplicate points removed, ${accepted.length} unique points kept).`,
    stats: {
      sourceCount: validAnswers.length,
      commonPointsCount: accepted.filter((a) => a.support > 1).length,
      uniquePointsMerged: accepted.length,
      duplicatesRemoved,
    },
  };
}

/**
 * Compresses an existing answer into ultra-compact A4 multi-column micro notes.
 */
export async function condenseMicroNotesClient(input: {
  questionText: string;
  existingAnswer: string;
  marks: number;
  subject?: string;
  settings: AppSettings;
  project?: Project;
  entry?: QAEntry;
}): Promise<ClientAiResult> {
  if (!input.existingAnswer.trim()) {
    throw new Error('Add or generate an answer first before condensing to Micro Notes.');
  }

  const spaceGuide =
    input.project && input.entry
      ? computeColumnSpaceBudget(input.project, input.entry.id)
      : null;

  const targetWords = spaceGuide ? Math.max(50, Math.round(spaceGuide.wordBudget * 0.7)) : 120;
  const maxLines = spaceGuide ? Math.max(10, Math.round(spaceGuide.maxLines * 0.8)) : 22;

  const llm = await callClientLLM(
    'Compress this exam answer into ultra-compact A4 multi-column Micro Notes preserving every key term, formula, and comparison in minimal lines.',
    `Question (${input.marks} Marks): ${input.questionText}\n\nAnswer:\n${input.existingAnswer}`,
    input.settings,
    {
      mode: 'condense',
      questionText: input.questionText,
      existingAnswer: input.existingAnswer,
      marks: input.marks,
      subject: input.subject,
      targetWords,
      maxLines,
      columns: input.project?.pageSettings.columns || input.settings.defaultColumns,
    }
  );

  if (!llm.ok) {
    throw new Error(llm.error || 'Could not condense answer into compact Micro Notes.');
  }

  return {
    mode: 'condense',
    provider: llm.provider,
    usedExternalLLM: true,
    answerFormatted: formatRawAnswerForNotes(llm.text),
    needsReview: false,
    reviewNote: `Compact Micro Notes created via ${llm.provider}.`,
  };
}
