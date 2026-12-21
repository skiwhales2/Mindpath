import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

const AI_REQUEST_TIMEOUT_MS = 40_000;

let sharedClient: GoogleGenAI | null = null;
let sharedClientKey: string | undefined;
let hydrogenCooldownUntil = 0;

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.',
    );
  }
  if (!sharedClient || sharedClientKey !== apiKey) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    sharedClientKey = apiKey;
    hydrogenCooldownUntil = 0;
  }
  return sharedClient;
}

// Lightweight concurrency gate so burst requests do not overwhelm Gemini RPM limits
const MAX_CONCURRENT_AI = 2;
let activeAiCount = 0;
const waitQueue: Array<() => void> = [];

async function withConcurrencySlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeAiCount >= MAX_CONCURRENT_AI) {
    await new Promise<void>((resolve) => waitQueue.push(resolve));
  }
  activeAiCount += 1;
  try {
    return await fn();
  } finally {
    activeAiCount -= 1;
    const next = waitQueue.shift();
    if (next) next();
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isDailyQuotaError(error: unknown): boolean {
  const msg = errorText(error).toLowerCase();
  return (
    msg.includes('per day') ||
    msg.includes('requests per day') ||
    /retry in \d+h/i.test(msg) ||
    /retry in \d+m/i.test(msg)
  );
}

function isRateLimitOrTransientError(error: unknown): boolean {
  const msg = errorText(error).toUpperCase();
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('RATE') ||
    msg.includes('QUOTA') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('TIMEOUT') ||
    msg.includes('ABORT') ||
    msg.includes('ECONNRESET')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withAiRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  return withConcurrencySlot(async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        // Never sleep-retry daily quota exhaustion — fail or fall back immediately
        if (isDailyQuotaError(err) || !isRateLimitOrTransientError(err) || attempt === maxRetries) {
          throw err;
        }
        await sleep(1000 + Math.floor(Math.random() * 350));
      }
    }
    throw lastErr;
  });
}

async function runWithHydrogenThenFallback<T>(
  runner: (model: string, useThinking: boolean) => Promise<T>,
  preferFallbackOnly = false,
): Promise<T> {
  const shouldSkipHydrogen = preferFallbackOnly || Date.now() < hydrogenCooldownUntil;

  if (!shouldSkipHydrogen) {
    try {
      return await withAiRetry(() => runner(GEMINI_MODEL, true), 1);
    } catch (err) {
      if (!isRateLimitOrTransientError(err)) {
        throw err;
      }
      if (isDailyQuotaError(err)) {
        // Skip hammering exhausted daily quota for 5 minutes
        hydrogenCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
    }
  }

  return await withAiRetry(() => runner(GEMINI_FALLBACK_MODEL, false), 1);
}

export function parseJsonSafe<T>(raw: string | undefined, fallbackMsg: string): T {
  if (!raw || !raw.trim()) {
    throw new Error(fallbackMsg);
  }
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error(fallbackMsg);
  }
}

export async function createJsonInteraction<T>(params: {
  input: Parameters<GoogleGenAI['interactions']['create']>[0]['input'];
  systemInstruction: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'low' | 'medium';
  preferFastModel?: boolean;
}): Promise<T> {
  const ai = getAiClient();
  const resolvedThinking = params.thinkingLevel || 'low';

  const interaction = await runWithHydrogenThenFallback(
    (model, useThinking) =>
      ai.interactions.create(
        {
          model,
          input: params.input,
          system_instruction: params.systemInstruction,
          ...(useThinking ? { generation_config: { thinking_level: resolvedThinking } } : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        },
        {
          retries: { strategy: 'none' },
          timeout_ms: AI_REQUEST_TIMEOUT_MS,
        },
      ),
    Boolean(params.preferFastModel),
  );

  return parseJsonSafe<T>(
    interaction.output_text,
    'The AI model returned an empty structured response.',
  );
}

export async function createStreamInteraction(params: {
  input: Parameters<GoogleGenAI['interactions']['create']>[0]['input'];
  systemInstruction: string;
  thinkingLevel?: 'low' | 'medium';
}) {
  const ai = getAiClient();
  const resolvedThinking = params.thinkingLevel || 'low';

  return runWithHydrogenThenFallback((model, useThinking) =>
    ai.interactions.create(
      {
        model,
        input: params.input,
        system_instruction: params.systemInstruction,
        ...(useThinking ? { generation_config: { thinking_level: resolvedThinking } } : {}),
        stream: true,
        store: false,
      },
      {
        retries: { strategy: 'none' },
        timeout_ms: AI_REQUEST_TIMEOUT_MS,
      },
    ),
  );
}

export function formatGeminiError(error: unknown): { status: number; message: string } {
  const rawMessage = errorText(error);
  if (rawMessage.includes('GEMINI_API_KEY')) {
    return { status: 500, message: rawMessage };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    if (isDailyQuotaError(error)) {
      return {
        status: 429,
        message:
          'Daily Gemini Free Tier quota reached. Please try again later or check your quota in AI Studio.',
      };
    }
    return {
      status: 429,
      message:
        'AI rate limit reached temporarily. Please wait 15–20 seconds and try again.',
    };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.',
    };
  }
  if (rawMessage.toLowerCase().includes('timeout') || rawMessage.toLowerCase().includes('abort')) {
    return {
      status: 504,
      message: 'The AI request took too long to respond. Please try again.',
    };
  }
  return { status: 500, message: rawMessage || 'Unexpected AI service error.' };
}

