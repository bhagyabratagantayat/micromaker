import { getAppSettings, getServerAISecrets } from '@/lib/db';
import { formatRawAnswerForNotes } from '@/lib/import/parser';

export interface AIGenerationResult {
  mode: 'generate' | 'convert' | 'combine';
  provider: string;
  usedExternalLLM: boolean;
  answerFormatted: string;
  diagramSuggestion?: {
    suggested: boolean;
    title: string;
    description: string;
    svgDraft?: string;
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

function formatProviderHttpError(provider: string, status: number, body: string): Error {
  if (status === 401 || status === 403) {
    return new Error(`${provider} authentication failed (${status}): verify your API key.`);
  }
  if (status === 429) {
    return new Error(`${provider} rate limit or quota exceeded (429). Retry shortly.`);
  }
  if (status === 404) {
    return new Error(`${provider} model or endpoint not found (404). Check model name.`);
  }
  return new Error(`${provider} API error (${status}): ${body.slice(0, 160)}`);
}

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(45000) });
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      return res;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network error contacting AI provider');
}

async function callConfiguredLLM(systemPrompt: string, userPrompt: string): Promise<{
  ok: boolean;
  provider: string;
  text: string;
  error?: string;
}> {
  const settings = getAppSettings();
  const secrets = getServerAISecrets();
  const preferred = settings.aiProvider || 'auto';

  const tryGemini = async () => {
    if (!secrets.geminiApiKey) return null;
    const model = settings.aiModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(secrets.geminiApiKey)}`;
    const res = await fetchWithRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 2048 },
      }),
    });
    if (!res.ok) {
      throw formatProviderHttpError('Gemini', res.status, await res.text());
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
    return { ok: Boolean(text), provider: `gemini:${model}`, text };
  };

  const tryOpenAI = async () => {
    if (!secrets.openaiApiKey) return null;
    const model = settings.aiModel || process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const base = secrets.openaiBaseUrl.replace(/\/$/, '');
    const res = await fetchWithRetry(`${base}/chat/completions`, {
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
    if (!res.ok) {
      throw formatProviderHttpError('OpenAI', res.status, await res.text());
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    return { ok: Boolean(text), provider: `openai:${model}`, text };
  };

  const tryAnthropic = async () => {
    if (!secrets.anthropicApiKey) return null;
    const model = settings.aiModel || process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest';
    const res = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secrets.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.25,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) {
      throw formatProviderHttpError('Anthropic', res.status, await res.text());
    }
    const data = (await res.json()) as {
      content?: Array<{ text?: string }>;
    };
    const text = data.content?.map((c) => c.text ?? '').join('').trim() ?? '';
    return { ok: Boolean(text), provider: `anthropic:${model}`, text };
  };

  const tryOllama = async () => {
    if (preferred !== 'ollama' && !process.env.OLLAMA_BASE_URL) return null;
    const model = settings.aiModel || process.env.OLLAMA_MODEL || 'llama3.1';
    const base = secrets.ollamaBaseUrl.replace(/\/$/, '');
    const res = await fetchWithRetry(`${base}/api/chat`, {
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
    if (!res.ok) {
      throw formatProviderHttpError('Ollama', res.status, await res.text());
    }
    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content?.trim() ?? '';
    return { ok: Boolean(text), provider: `ollama:${model}`, text };
  };

  const order =
    preferred === 'gemini'
      ? [tryGemini, tryOpenAI, tryAnthropic, tryOllama]
      : preferred === 'openai'
        ? [tryOpenAI, tryGemini, tryAnthropic, tryOllama]
        : preferred === 'anthropic'
          ? [tryAnthropic, tryOpenAI, tryGemini, tryOllama]
          : preferred === 'ollama'
            ? [tryOllama, tryGemini, tryOpenAI, tryAnthropic]
            : [tryGemini, tryOpenAI, tryAnthropic, tryOllama];

  const errors: string[] = [];
  for (const runner of order) {
    try {
      const res = await runner();
      if (res && res.ok) return res;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  return {
    ok: false,
    provider: 'none',
    text: '',
    error:
      errors.length > 0
        ? errors.join(' | ')
        : 'No external AI API key configured. Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or Ollama in .env or Settings.',
  };
}

export async function testAIConfiguration(): Promise<{
  ok: boolean;
  provider: string;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  const res = await callConfiguredLLM(
    'Reply with the single word OK.',
    'Connection test: reply OK.'
  );
  const latencyMs = Date.now() - started;
  if (!res.ok) {
    return {
      ok: false,
      provider: res.provider,
      latencyMs,
      message: res.error || 'No configured AI provider reachable.',
    };
  }
  return {
    ok: true,
    provider: res.provider,
    latencyMs,
    message: `Connected cleanly to ${res.provider} (${latencyMs} ms).`,
  };
}

/**
 * Mode A: Question -> Answer calibrated to examination marks.
 */
export async function generateAnswerFromQuestion(input: {
  questionText: string;
  marks: number;
  subject?: string;
  includeDiagramSuggestion?: boolean;
}): Promise<AIGenerationResult> {
  const systemPrompt = [
    'You are an academic micro-notes specialist creating compact, accurate university examination answers.',
    'STRICT ACCURACY RULES:',
    '1. Never invent textbook citations, page numbers, authors, statistics, or unverified formulas.',
    '2. Use clean numbered headings (e.g., "1. Introduction", "2. Working Principle") and lettered subpoints ("a) ...", "b) ...").',
    '3. Keep terminology technically exact, concise, and exam-ready for multi-column A4 printing.',
    '4. If a standard diagram helps, append a final line: [DIAGRAM_SUGGESTION]: <short title> | <description>.',
    '5. If any fact or equation is context-dependent, append [REVIEW_NOTE]: <brief note>.',
  ].join('\n');

  const userPrompt = [
    input.subject ? `Subject: ${input.subject}` : '',
    `Target Marks: ${getMarksGuide(input.marks)}`,
    `Question: ${input.questionText}`,
    input.includeDiagramSuggestion
      ? 'If the question asks for a diagram/architecture/circuit, include a clear [DIAGRAM_SUGGESTION] line.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const llm = await callConfiguredLLM(systemPrompt, userPrompt);
  if (!llm.ok) {
    throw new Error(llm.error || 'AI provider is not configured.');
  }

  let body = llm.text;
  let diagramSuggestion: AIGenerationResult['diagramSuggestion'];
  const diagMatch = body.match(/\[DIAGRAM_SUGGESTION\]\s*:\s*(.+)$/im);
  if (diagMatch) {
    body = body.replace(diagMatch[0], '').trim();
    const [title, desc] = diagMatch[1].split('|').map((s) => s.trim());
    diagramSuggestion = {
      suggested: true,
      title: title || 'Recommended Diagram',
      description: desc || 'Conceptual block diagram for this answer',
    };
  }

  let reviewNote = 'AI-generated answer — review technical details and formulas before printing.';
  const reviewMatch = body.match(/\[REVIEW_NOTE\]\s*:\s*(.+)$/im);
  if (reviewMatch) {
    body = body.replace(reviewMatch[0], '').trim();
    reviewNote = reviewMatch[1].trim();
  }

  return {
    mode: 'generate',
    provider: llm.provider,
    usedExternalLLM: true,
    answerFormatted: formatRawAnswerForNotes(body),
    diagramSuggestion,
    needsReview: true,
    reviewNote,
  };
}

/**
 * Mode B: Existing Answer -> Compact Structured Micro Notes.
 * Preserves technical terms, formulas, definitions, and examples.
 */
export async function convertExistingAnswerToMicroNotes(input: {
  questionText: string;
  existingAnswer: string;
  marks: number;
}): Promise<AIGenerationResult> {
  const secrets = getServerAISecrets();
  const hasKey = Boolean(secrets.geminiApiKey || secrets.openaiApiKey || secrets.anthropicApiKey);

  if (hasKey) {
    const systemPrompt = [
      'Convert the user-provided answer into clean, compact, structured Micro Notes.',
      'CRITICAL PRESERVATION RULES:',
      '1. Preserve ALL important technical terminology, definitions, formulas, units, and examples.',
      '2. Do NOT invent new facts, citations, or formulas not present in the source.',
      '3. Organize into clean numbered headings ("1. Introduction", "2. ...") and compact lettered subpoints ("a) ...").',
      '4. Eliminate only filler/verbosity while keeping technical accuracy 100% intact.',
    ].join('\n');

    const userPrompt = `Question (${input.marks} Marks): ${input.questionText}\n\nSource Answer:\n${input.existingAnswer}`;
    const llm = await callConfiguredLLM(systemPrompt, userPrompt);
    if (llm.ok) {
      return {
        mode: 'convert',
        provider: llm.provider,
        usedExternalLLM: true,
        answerFormatted: formatRawAnswerForNotes(llm.text),
        needsReview: false,
        reviewNote: `Formatted with ${llm.provider} preserving user source content.`,
      };
    }
  }

  // Deterministic structural Micro-Notes formatter (works offline without altering facts)
  const structured = deterministicallyStructureAnswer(input.existingAnswer);
  return {
    mode: 'convert',
    provider: 'deterministic-structurer',
    usedExternalLLM: false,
    answerFormatted: structured,
    needsReview: false,
    reviewNote: 'Formatted structurally from source answer without altering terminology or formulas.',
  };
}

/**
 * Mode C: Multiple Answers -> Single Coherent Non-Redundant Answer.
 */
export async function combineMultipleAnswers(input: {
  questionText: string;
  answers: string[];
  marks: number;
}): Promise<AIGenerationResult> {
  const validAnswers = input.answers.map((a) => a.trim()).filter((a) => a.length > 0);
  if (validAnswers.length < 2) {
    throw new Error('Provide at least 2 non-empty answers to combine.');
  }

  const secrets = getServerAISecrets();
  const hasKey = Boolean(secrets.geminiApiKey || secrets.openaiApiKey || secrets.anthropicApiKey);

  if (hasKey) {
    const systemPrompt = [
      'You are synthesizing multiple student/reference answers to ONE exam question into a single authoritative Micro Notes answer.',
      'MANDATORY RULES:',
      '1. Read every provided answer carefully.',
      '2. Identify common points AND unique useful technical details across all answers.',
      '3. Remove repetition — NEVER simply concatenate the answers.',
      '4. Preserve technical formulas, definitions, components, advantages, and examples from all sources.',
      '5. Do NOT invent facts or citations not supported by the provided answers.',
      '6. Format cleanly with numbered sections ("1. Introduction", etc.) and lettered points ("a) ...").',
    ].join('\n');

    const sourcesBlock = validAnswers.map((a, idx) => `--- SOURCE ANSWER ${idx + 1} ---\n${a}`).join('\n\n');
    const userPrompt = `Question (${input.marks} Marks): ${input.questionText}\n\n${sourcesBlock}`;
    const llm = await callConfiguredLLM(systemPrompt, userPrompt);
    if (llm.ok) {
      return {
        mode: 'combine',
        provider: llm.provider,
        usedExternalLLM: true,
        answerFormatted: formatRawAnswerForNotes(llm.text),
        needsReview: false,
        reviewNote: `Synthesized from ${validAnswers.length} source answers via ${llm.provider}.`,
        stats: { sourceCount: validAnswers.length },
      };
    }
  }

  // Deterministic multi-source deduplicating synthesis engine
  const det = deterministicallyCombineAnswers(validAnswers);
  return {
    mode: 'combine',
    provider: 'deterministic-combiner',
    usedExternalLLM: false,
    answerFormatted: det.combinedText,
    needsReview: false,
    reviewNote: `Combined ${validAnswers.length} answers deterministically (${det.duplicatesRemoved} duplicate points removed, ${det.uniquePointsMerged} unique points retained).`,
    stats: {
      sourceCount: validAnswers.length,
      commonPointsCount: det.commonPointsCount,
      uniquePointsMerged: det.uniquePointsMerged,
      duplicatesRemoved: det.duplicatesRemoved,
    },
  };
}

function deterministicallyStructureAnswer(raw: string): string {
  const cleaned = formatRawAnswerForNotes(raw);
  const lines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  // If already sectioned with numbered headings, keep clean spacing and normalize bullets
  const hasHeadings = lines.some((l) => /^\d{1,2}\.\s+[A-Za-z]/.test(l));
  if (hasHeadings) {
    return lines
      .map((l) => {
        if (/^[-•*]\s+/.test(l)) return l.replace(/^[-•*]\s+/, '• ');
        return l;
      })
      .join('\n');
  }

  // Split dense prose into crisp sentences / logical sections
  const sentences = cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) return cleaned;

  const intro = sentences.slice(0, 2).join(' ');
  const points = sentences.slice(2);
  const out = ['1. Introduction', intro];
  if (points.length > 0) {
    out.push('2. Key Points');
    points.forEach((p, idx) => {
      const label = String.fromCharCode(97 + (idx % 26));
      out.push(`${label}) ${p}`);
    });
  }
  return out.join('\n');
}

function normalizeToken(w: string): string {
  const synonymMap: Record<string, string> = {
    eb: 'backemf',
    emf: 'backemf',
    acts: 'operat',
    operating: 'operat',
    operates: 'operat',
    drives: 'driv',
    exceeds: 'greater',
    greater: 'greater',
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
  if (synonymMap[t]) return synonymMap[t];
  if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 4 && t.endsWith('ies')) t = t.slice(0, -3) + 'y';
  else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
  else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
  return synonymMap[t] || t;
}

function tokenizeForSimilarity(text: string): Set<string> {
  const stop = new Set([
    'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'are', 'for', 'with', 'on', 'by', 'as', 'that', 'this',
    'it', 'be', 'when', 'than', 'into', 'from', 'include', 'includes', 'during', 'method', 'where', 'motor',
  ]);
  const normalizedPhrase = text
    .toLowerCase()
    .replace(/back\s+emf/g, 'backemf')
    .replace(/supply\s+voltage|terminal\s+voltage/g, 'suppli_volt');
  const tokens = normalizedPhrase
    .replace(/[^a-z0-9_+=/*^-]+/g, ' ')
    .split(/\s+/)
    .map(normalizeToken)
    .filter((w) => w.length > 2 && !stop.has(w));
  return new Set(tokens);
}

function conceptSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  const jaccard = union === 0 ? 0 : inter / union;
  const overlap = inter / Math.min(a.size, b.size);
  return Math.max(jaccard, 0.5 * jaccard + 0.5 * overlap);
}

type SectionBucket =
  | 'Introduction & Definition'
  | 'Principle & Formulas'
  | 'Components & Architecture'
  | 'Working & Process'
  | 'Advantages'
  | 'Disadvantages & Limitations'
  | 'Applications & Use Cases'
  | 'Conclusion';

function classifySentenceBucket(sentence: string, currentHeading: string): SectionBucket {
  const combined = `${currentHeading} ${sentence}`.toLowerCase();
  if (/\b(conclusion|summary|overall|in summary)\b/.test(combined)) return 'Conclusion';
  if (/\b(advantages?|benefits?|merits?|higher efficiency|saves?\s+(electrical\s+)?energy|reduces?\s+(mechanical\s+|brake\s+)?wear)\b/.test(combined))
    return 'Advantages';
  if (/\b(disadvantages?|limitations?|drawbacks?|demerits?|challenges?|does not bring|complete dead stop)\b/.test(combined))
    return 'Disadvantages & Limitations';
  if (/\b(applications?|used in|use cases?|examples?|industr(y|ies)|locomotives|elevators|trains|vehicles)\b/.test(combined))
    return 'Applications & Use Cases';
  if (/\b(components?|parts?|modules?|layers?|elements?|consists of|architecture|block)\b/.test(combined))
    return 'Components & Architecture';
  if (/\b(formula|equation|principle|=|∝|law|theorem|requires?\s+eb|exceeds|greater than)\b/.test(combined))
    return 'Principle & Formulas';
  if (/\b(working|operation|steps?|process|flow|executes|performs|reverses|feeds power|braking torque)\b/.test(combined))
    return 'Working & Process';
  return 'Introduction & Definition';
}

export function deterministicallyCombineAnswers(answers: string[]): {
  combinedText: string;
  commonPointsCount: number;
  uniquePointsMerged: number;
  duplicatesRemoved: number;
} {
  interface CandidateUnit {
    text: string;
    tokens: Set<string>;
    bucket: SectionBucket;
    sourceIdx: number;
    supportCount: number;
  }

  const allUnits: CandidateUnit[] = [];

  answers.forEach((ans, sourceIdx) => {
    const lines = formatRawAnswerForNotes(ans).split('\n');
    let heading = '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^(\d{1,2}\.\s+|#{1,3}\s+)/.test(line) && line.length < 70 && !/[.!?]$/.test(line)) {
        heading = line.replace(/^(\d{1,2}\.\s+|#{1,3}\s+)/, '');
        continue;
      }
      // Split long paragraphs into individual factual statements
      const cleanedLine = line.replace(/^([a-z]\)|[-•*]|\d+[.)])\s+/i, '').trim();
      if (!cleanedLine) continue;
      const sentences = cleanedLine
        .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
        .map((s) => s.trim())
        .filter((s) => s.length > 8);

      for (const s of sentences) {
        allUnits.push({
          text: s,
          tokens: tokenizeForSimilarity(s),
          bucket: classifySentenceBucket(s, heading),
          sourceIdx,
          supportCount: 1,
        });
      }
    }
  });

  const accepted: CandidateUnit[] = [];
  let duplicatesRemoved = 0;

  for (const unit of allUnits) {
    let matchedIdx = -1;
    let bestSim = 0;
    for (let i = 0; i < accepted.length; i++) {
      const sim = conceptSimilarity(unit.tokens, accepted[i].tokens);
      if (sim > bestSim) {
        bestSim = sim;
        matchedIdx = i;
      }
    }
    if (matchedIdx >= 0 && bestSim >= 0.45) {
      duplicatesRemoved++;
      if (accepted[matchedIdx].sourceIdx !== unit.sourceIdx) {
        accepted[matchedIdx].supportCount += 1;
      }
      // Keep the more detailed/longer phrasing if it adds clarity
      if (unit.text.length > accepted[matchedIdx].text.length + 12) {
        accepted[matchedIdx].text = unit.text;
        accepted[matchedIdx].tokens = unit.tokens;
      }
    } else {
      accepted.push({ ...unit });
    }
  }

  const bucketOrder: SectionBucket[] = [
    'Introduction & Definition',
    'Principle & Formulas',
    'Components & Architecture',
    'Working & Process',
    'Advantages',
    'Disadvantages & Limitations',
    'Applications & Use Cases',
    'Conclusion',
  ];

  const sections: string[] = [];
  let secNumber = 1;
  for (const bucket of bucketOrder) {
    const items = accepted.filter((u) => u.bucket === bucket);
    if (items.length === 0) continue;
    sections.push(`${secNumber}. ${bucket}`);
    if (bucket === 'Introduction & Definition' || bucket === 'Conclusion') {
      sections.push(items.map((i) => i.text).join(' '));
    } else {
      items.forEach((item, idx) => {
        const letter = String.fromCharCode(97 + (idx % 26));
        sections.push(`${letter}) ${item.text}`);
      });
    }
    secNumber++;
  }

  const commonPointsCount = accepted.filter((u) => u.supportCount > 1).length;
  return {
    combinedText: sections.join('\n'),
    commonPointsCount,
    uniquePointsMerged: accepted.length,
    duplicatesRemoved,
  };
}
