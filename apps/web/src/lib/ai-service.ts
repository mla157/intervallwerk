import { AiClient, defaultAiBaseUrl, type AiMessage, type AiProvider } from '@intervallwerk/integrations';
import type { ZodType } from 'zod';
import { audit, get, getJsonState, nowIso, run, setState } from './db';
import { decryptSecret, encryptSecret } from './crypto';

export interface AiConnectionRow {
  provider: AiProvider;
  base_url: string | null;
  model: string;
  api_key_encrypted: string | null;
  status: string;
  last_tested_at: string | null;
  last_error: string | null;
  updated_at: string | null;
}

export const AI_PROVIDERS: Array<{ value: AiProvider; label: string; hint: string; defaultModel: string; needsKey: boolean }> = [
  {
    value: 'opencode-go',
    label: 'OpenCode Go (via companion go-proxy)',
    hint: 'Uses your OpenCode Go allowance through the optional, separately run go-proxy project. The app sends your key to that proxy; the proxy adds x-opencode-session.',
    defaultModel: 'deepseek-v4.1-flash',
    needsKey: true,
  },
  {
    value: 'opencode-console',
    label: 'OpenCode Console (pay-as-you-go)',
    hint: 'Direct to OpenCode’s OpenAI-compatible inference endpoint with a Console balance key. No session header / coding-agent caveat.',
    defaultModel: 'deepseek-v4.1-flash',
    needsKey: true,
  },
  {
    value: 'openai-compatible',
    label: 'Generic OpenAI-compatible API',
    hint: 'OpenAI, OpenRouter, Groq, LM Studio, vLLM, or any OpenAI-compatible /chat/completions endpoint.',
    defaultModel: 'gpt-4o-mini',
    needsKey: true,
  },
  {
    value: 'ollama',
    label: 'Ollama (local, free)',
    hint: 'Local model on your machine or host. No API key needed. Use a tool/JSON-capable model. Zero marginal cost.',
    defaultModel: 'llama3.1:8b',
    needsKey: false,
  },
];

export function getAiConnection(): AiConnectionRow | null {
  return get<AiConnectionRow>('SELECT * FROM ai_connections WHERE id = 1') ?? null;
}

export function resolveAiBaseUrl(provider: AiProvider, configured: string | null | undefined): string {
  const trimmed = configured?.trim();
  if (trimmed) return trimmed.replace(/\/+$/, '');
  if (provider === 'opencode-go') {
    return (process.env.GO_PROXY_URL || 'http://localhost:8080/v1').replace(/\/+$/, '');
  }
  return defaultAiBaseUrl(provider);
}

export function saveAiConnection(input: { provider: AiProvider; base_url?: string; model: string; api_key?: string }): void {
  const existing = getAiConnection();
  const apiKeyTrimmed = (input.api_key ?? '').trim();
  const encrypted = apiKeyTrimmed
    ? encryptSecret(apiKeyTrimmed)
    : existing && existing.provider === input.provider
      ? existing.api_key_encrypted
      : null;
  const baseUrl = (input.base_url ?? '').trim() || null;
  const now = nowIso();
  run(
    `INSERT INTO ai_connections (id, provider, base_url, model, api_key_encrypted, status, updated_at)
     VALUES (1, ?, ?, ?, ?, 'untested', ?)
     ON CONFLICT(id) DO UPDATE SET provider = excluded.provider, base_url = excluded.base_url, model = excluded.model,
       api_key_encrypted = excluded.api_key_encrypted, status = 'untested', updated_at = excluded.updated_at`,
    input.provider,
    baseUrl,
    input.model.trim(),
    encrypted,
    now,
  );
  audit('ai.configured', { provider: input.provider, model: input.model.trim(), baseUrl: baseUrl ?? 'default', hasKey: Boolean(encrypted) });
}

function isPrivateHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal') || h === 'host.docker.internal' || h === 'go-proxy' || h === 'ollama') return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/**
 * SSRF guard for custom AI endpoints. OpenCode Go is allowed to target the companion go-proxy.
 * Private/local targets (Ollama, LM Studio, ...) require ALLOW_LOCAL_AI=true; cloud metadata is always blocked.
 */
export function aiBaseUrlError(provider: AiProvider, baseUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return 'The AI base URL is not a valid URL.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'The AI base URL must use http:// or https://.';
  const host = url.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') return 'Cloud metadata addresses are not allowed.';
  if (provider !== 'opencode-go' && isPrivateHostname(host) && process.env.ALLOW_LOCAL_AI !== 'true') {
    return 'Private/local AI endpoints are blocked by default. Set ALLOW_LOCAL_AI=true to allow Ollama or local OpenAI-compatible servers.';
  }
  return null;
}

export function getAiClient(): AiClient | null {
  const row = getAiConnection();
  if (!row?.model) return null;
  const provider = row.provider;
  const meta = AI_PROVIDERS.find((p) => p.value === provider);
  const baseUrl = resolveAiBaseUrl(provider, row.base_url);
  if (aiBaseUrlError(provider, baseUrl)) return null;
  const apiKey = decryptSecret(row.api_key_encrypted);
  if ((meta?.needsKey ?? true) && !apiKey) return null;
  return new AiClient({ provider, baseUrl, apiKey: apiKey || undefined, model: row.model });
}

export async function testAiConnection(): Promise<{ ok: boolean; error?: string; models?: string[] }> {
  const row = getAiConnection();
  if (!row) return { ok: false, error: 'No AI provider configured yet.' };
  const now = nowIso();
  const baseUrl = resolveAiBaseUrl(row.provider, row.base_url);
  const urlError = aiBaseUrlError(row.provider, baseUrl);
  if (urlError) {
    run('UPDATE ai_connections SET status = ?, last_tested_at = ?, last_error = ? WHERE id = 1', 'error', now, urlError);
    return { ok: false, error: urlError };
  }
  const client = getAiClient();
  if (!client) {
    const error = 'An API key is required for this provider.';
    run('UPDATE ai_connections SET status = ?, last_tested_at = ?, last_error = ? WHERE id = 1', 'error', now, error);
    return { ok: false, error };
  }
  try {
    const res = await client.testConnection();
    if (res.ok) {
      run('UPDATE ai_connections SET status = ?, last_tested_at = ?, last_error = NULL WHERE id = 1', 'connected', now);
      audit('ai.tested', { ok: true, provider: row.provider, model: row.model });
      return { ok: true, models: res.models };
    }
    run('UPDATE ai_connections SET status = ?, last_tested_at = ?, last_error = ? WHERE id = 1', 'error', now, res.error);
    audit('ai.tested', { ok: false, provider: row.provider, error: res.error });
    return { ok: false, error: res.error };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'AI connection test failed';
    run('UPDATE ai_connections SET status = ?, last_tested_at = ?, last_error = ? WHERE id = 1', 'error', now, error);
    return { ok: false, error };
  }
}

export interface AiUsageTotals {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  lastCallAt?: string;
  lastModel?: string;
}

export function getAiUsage(): AiUsageTotals {
  return getJsonState<AiUsageTotals>('ai_usage', { calls: 0, promptTokens: 0, completionTokens: 0 });
}

function recordAiUsage(model: string | undefined, usage?: { promptTokens?: number; completionTokens?: number }): void {
  const cur = getAiUsage();
  setState(
    'ai_usage',
    JSON.stringify({
      calls: cur.calls + 1,
      promptTokens: cur.promptTokens + (usage?.promptTokens ?? 0),
      completionTokens: cur.completionTokens + (usage?.completionTokens ?? 0),
      lastCallAt: nowIso(),
      lastModel: model ?? cur.lastModel,
    } satisfies AiUsageTotals),
  );
}

/**
 * Optional AI helper. Returns null when AI is not configured or fails, so callers can fall back
 * to deterministic behavior. Never throws and never logs secrets.
 */
export async function aiText(messages: AiMessage[], opts?: { temperature?: number; maxTokens?: number }): Promise<string | null> {
  const client = getAiClient();
  if (!client) return null;
  try {
    const res = await client.chat(messages, opts);
    recordAiUsage(undefined, res.usage);
    return res.text.trim() || null;
  } catch {
    return null;
  }
}

export async function aiJson<T>(messages: AiMessage[], schema: ZodType<T>, opts?: { temperature?: number; maxTokens?: number }): Promise<T | null> {
  const client = getAiClient();
  if (!client) return null;
  try {
    const res = await client.chatJSON<T>(messages, schema, opts);
    recordAiUsage(undefined, res.usage);
    return res.data;
  } catch {
    return null;
  }
}
