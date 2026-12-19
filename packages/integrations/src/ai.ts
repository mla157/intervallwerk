import type { ZodType } from 'zod';

export type AiProvider = 'opencode-go' | 'opencode-console' | 'openai-compatible' | 'ollama';

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiConfig {
  provider: AiProvider;
  /** Base URL override (e.g. a custom OpenAI-compatible gateway). Defaults per provider. */
  baseUrl?: string;
  apiKey?: string;
  model: string;
  fetchImpl?: typeof fetch;
  /** Default sampling temperature (0.3 when omitted). */
  temperature?: number;
  /** Default `max_tokens` (omitted from requests when unset). */
  maxTokens?: number;
  /** Per-request timeout in milliseconds (default 60s). */
  timeoutMs?: number;
}

export interface AiUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AiResult {
  text: string;
  usage?: AiUsage;
  model?: string;
}

export type AiErrorCode = 'config' | 'auth' | 'rate_limit' | 'network' | 'timeout' | 'http' | 'parse' | 'validation';

export class AiClientError extends Error {
  code: AiErrorCode;
  status?: number;

  constructor(message: string, code: AiErrorCode, status?: number) {
    super(message);
    this.name = 'AiClientError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

const DEFAULT_AI_TIMEOUT_MS = 60_000;
const DEFAULT_TEMPERATURE = 0.3;
const JSON_REPAIR_INSTRUCTION =
  'Your previous response was invalid. Return only JSON matching the required schema. Do not include markdown code fences, explanations, or any text outside the JSON value.';

/** Default OpenAI-compatible base URL for a provider. */
export function defaultAiBaseUrl(provider: AiProvider): string {
  switch (provider) {
    case 'opencode-go':
      return 'http://localhost:8080/v1';
    case 'opencode-console':
      return 'https://opencode.ai/inference/openai/v1';
    case 'openai-compatible':
      return 'https://api.openai.com/v1';
    case 'ollama':
      return 'http://localhost:11434/v1';
    default:
      throw new AiClientError(`Unsupported AI provider: ${String(provider)}`, 'config');
  }
}

function isKnownProvider(value: unknown): value is AiProvider {
  return value === 'opencode-go' || value === 'opencode-console' || value === 'openai-compatible' || value === 'ollama';
}

/** Removes trailing slashes and an accidentally included `/chat/completions` suffix. */
function normalizeBaseUrl(raw: string): string {
  let url = raw.trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/chat\/completions$/i, '');
  url = url.replace(/\/+$/, '');
  return url;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function errorName(err: unknown): string | undefined {
  if (err instanceof Error) return err.name;
  if (isRecord(err) && typeof err.name === 'string') return err.name;
  return undefined;
}

function isAbortLike(err: unknown): boolean {
  const name = errorName(err);
  return name === 'TimeoutError' || name === 'AbortError';
}

/** Timeout signal using `AbortSignal.timeout`, with a defensive fallback for older runtimes. */
function createTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs);
  const maybeUnref = timer as unknown as { unref?: () => void };
  if (typeof maybeUnref.unref === 'function') maybeUnref.unref();
  return controller.signal;
}

/** Removes the API key and common secret patterns (bearer tokens, sk- keys, key/value pairs). */
function redactSecrets(text: string, apiKey?: string): string {
  let out = text;
  if (apiKey && apiKey.length >= 3) out = out.split(apiKey).join('[REDACTED]');
  out = out.replace(/\bsk-[A-Za-z0-9_-]{6,}/g, '[REDACTED]');
  out = out.replace(
    /("?(?:api[_-]?key|authorization|access[_-]?token|refresh[_-]?token|id[_-]?token|password|secret)"?\s*[:=]\s*"?)([^"\s,}&]+)/gi,
    '$1[REDACTED]',
  );
  out = out.replace(/\bBearer\s+[^\s"',}]+/gi, 'Bearer [REDACTED]');
  return out;
}

/** Redacts, flattens whitespace, and truncates provider-supplied text. */
function makeSnippet(text: string, apiKey?: string, maxLength = 240): string {
  const cleaned = redactSecrets(text, apiKey).replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

/** Reads response text, falling back to `json()` for minimal Response-like mocks. */
async function readResponseText(
  response: Response,
  onAbort: (err: unknown) => AiClientError,
): Promise<string> {
  let text: string | undefined;
  if (typeof response.text === 'function') {
    try {
      text = await response.text();
    } catch (err) {
      if (isAbortLike(err)) throw onAbort(err);
      text = undefined;
    }
  }
  if (typeof text === 'string') return text;
  if (typeof response.json === 'function') {
    try {
      const data: unknown = await response.json();
      return data === undefined ? '' : (JSON.stringify(data) ?? '');
    } catch (err) {
      if (isAbortLike(err)) throw onAbort(err);
    }
  }
  return '';
}

/** Extracts the most useful message from a provider error body (JSON or plain text). */
function extractProviderError(rawText: string, apiKey?: string): string {
  const text = rawText.trim();
  if (text === '') return '';
  let message: string | undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed)) {
      const errorField = parsed.error;
      if (typeof errorField === 'string') {
        message = errorField;
      } else if (isRecord(errorField)) {
        if (typeof errorField.message === 'string') message = errorField.message;
        else if (typeof errorField.code === 'string') message = errorField.code;
      }
      if (message === undefined && typeof parsed.message === 'string') message = parsed.message;
      if (message === undefined && typeof parsed.detail === 'string') message = parsed.detail;
    }
  } catch {
    // Not JSON: fall back to the raw text below.
  }
  return makeSnippet(message ?? text, apiKey);
}

function buildHttpError(status: number, detail: string): AiClientError {
  const suffix = detail !== '' ? `: ${detail}` : '';
  if (status === 401 || status === 403) {
    return new AiClientError(`AI provider authentication failed (HTTP ${status})${suffix}`, 'auth', status);
  }
  if (status === 429) {
    return new AiClientError(`AI provider rate limit exceeded (HTTP ${status})${suffix}`, 'rate_limit', status);
  }
  return new AiClientError(`AI provider request failed with HTTP ${status}${suffix}`, 'http', status);
}

function isUnsupportedResponseFormatError(err: AiClientError): boolean {
  if (err.status !== 400) return false;
  return /response[_\s-]?format|json[_\s-]?mode|json_object|json mode/i.test(err.message);
}

function mapUsage(raw: unknown): AiUsage | undefined {
  if (!isRecord(raw)) return undefined;
  const prompt = toFiniteNumber(raw.prompt_tokens ?? raw.promptTokens ?? raw.input_tokens);
  const completion = toFiniteNumber(raw.completion_tokens ?? raw.completionTokens ?? raw.output_tokens);
  const total = toFiniteNumber(raw.total_tokens ?? raw.totalTokens);
  if (prompt === undefined && completion === undefined && total === undefined) return undefined;
  const usage: AiUsage = {};
  if (prompt !== undefined) usage.promptTokens = prompt;
  if (completion !== undefined) usage.completionTokens = completion;
  if (total !== undefined) usage.totalTokens = total;
  return usage;
}

function extractMessageContent(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (typeof part === 'string') {
        parts.push(part);
      } else if (isRecord(part) && typeof part.text === 'string') {
        parts.push(part.text);
      } else if (isRecord(part) && isRecord(part.text) && typeof part.text.value === 'string') {
        parts.push(part.text.value);
      }
    }
    return parts.length > 0 ? parts.join('') : undefined;
  }
  return undefined;
}

function parseChatCompletion(payload: unknown, fallbackModel: string): AiResult {
  if (!isRecord(payload)) {
    throw new AiClientError('AI provider returned an unexpected response shape', 'parse');
  }
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new AiClientError('AI provider response did not contain any choices', 'parse');
  }
  const first = choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new AiClientError('AI provider response did not contain a message', 'parse');
  }
  const content = extractMessageContent(first.message.content);
  if (content === undefined) {
    throw new AiClientError('AI provider response did not contain message text', 'parse');
  }
  const result: AiResult = { text: content };
  const usage = mapUsage(payload.usage);
  if (usage) result.usage = usage;
  const model = typeof payload.model === 'string' && payload.model.trim() !== '' ? payload.model : fallbackModel;
  if (model !== '') result.model = model;
  return result;
}

function extractModelIds(payload: unknown): string[] | undefined {
  if (!isRecord(payload)) return undefined;
  const source = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.models) ? payload.models : undefined;
  if (!source) return undefined;
  const ids: string[] = [];
  for (const item of source) {
    if (typeof item === 'string') {
      if (item.trim() !== '') ids.push(item);
    } else if (isRecord(item) && typeof item.id === 'string' && item.id.trim() !== '') {
      ids.push(item.id);
    }
  }
  return ids;
}

/** Removes an outer markdown code fence (` ```json ... ``` `) when the whole response is fenced. */
function stripOuterCodeFence(text: string): string {
  let s = text.trim();
  if (!s.startsWith('```')) return s;
  s = s.replace(/^```[A-Za-z0-9_-]*[ \t]*\r?\n?/, '');
  const lastFence = s.lastIndexOf('```');
  if (lastFence !== -1 && s.slice(lastFence + 3).trim() === '') {
    s = s.slice(0, lastFence);
  }
  return s.trim();
}

/** Finds the balanced `{...}` / `[...]` block starting at `start`, respecting JSON strings. */
function findBalancedJson(text: string, start: number): { text: string; end: number } | null {
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;
      if (depth === 0) return { text: text.slice(start, i + 1), end: i + 1 };
    }
  }
  return null;
}

/**
 * Extracts the first JSON object/array from model text. Tolerates markdown code fences
 * and surrounding prose.
 */
function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (trimmed === '') throw new Error('the response was empty');

  const unfenced = stripOuterCodeFence(trimmed);
  const directCandidates = unfenced === trimmed ? [trimmed] : [unfenced, trimmed];
  for (const candidate of directCandidates) {
    if (candidate === '') continue;
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Keep looking for an embedded JSON block.
    }
  }

  for (let start = 0; start < unfenced.length; start++) {
    const ch = unfenced[start];
    if (ch !== '{' && ch !== '[') continue;
    const block = findBalancedJson(unfenced, start);
    if (!block) continue;
    try {
      return JSON.parse(block.text) as unknown;
    } catch {
      // Skip past a balanced but invalid block (e.g. "{note}" in prose).
      start = block.end - 1;
    }
  }
  throw new Error('no valid JSON object or array found in the response');
}

type ParsedOutcome<T> = { ok: true; data: T } | { ok: false; code: 'parse' | 'validation'; message: string };

function parseAndValidate<T>(rawText: string, schema: ZodType<T>): ParsedOutcome<T> {
  let value: unknown;
  try {
    value = extractJsonFromText(rawText);
  } catch (err) {
    return { ok: false, code: 'parse', message: err instanceof Error ? err.message : 'the response is not valid JSON' };
  }
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, data: result.data };
  const issues = result.error.issues;
  const summary = issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.map((segment) => String(segment)).join('.');
      return `${path === '' ? '(root)' : path}: ${issue.message}`;
    })
    .join('; ');
  const extra = issues.length > 5 ? `; +${issues.length - 5} more issue(s)` : '';
  return {
    ok: false,
    code: 'validation',
    message: `${summary === '' ? 'value does not match the schema' : summary}${extra}`,
  };
}

export class AiClient {
  private readonly provider: AiProvider;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly temperature?: number;
  private readonly maxTokens?: number;
  private readonly timeoutMs: number;

  constructor(config: AiConfig) {
    this.provider = config.provider;
    this.model = typeof config.model === 'string' ? config.model.trim() : '';
    const rawBaseUrl = typeof config.baseUrl === 'string' ? config.baseUrl.trim() : '';
    const fallbackBaseUrl = rawBaseUrl === '' && isKnownProvider(config.provider) ? defaultAiBaseUrl(config.provider) : '';
    this.baseUrl = normalizeBaseUrl(rawBaseUrl !== '' ? rawBaseUrl : fallbackBaseUrl);
    const key = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
    this.apiKey = key === '' ? undefined : key;
    this.fetchImpl = config.fetchImpl;
    this.temperature = toFiniteNumber(config.temperature);
    this.maxTokens = toFiniteNumber(config.maxTokens);
    this.timeoutMs =
      typeof config.timeoutMs === 'number' && Number.isFinite(config.timeoutMs) && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_AI_TIMEOUT_MS;
  }

  private requiresApiKey(): boolean {
    return this.provider === 'openai-compatible' || this.provider === 'opencode-console';
  }

  /** Validates configuration at request time so incomplete settings can still be saved. */
  private validateConfig(): void {
    if (!isKnownProvider(this.provider)) {
      throw new AiClientError(`Unsupported AI provider: ${String(this.provider)}`, 'config');
    }
    if (this.model === '') throw new AiClientError('No AI model is configured', 'config');
    if (this.requiresApiKey() && !this.apiKey) {
      throw new AiClientError(`An API key is required for the "${this.provider}" provider`, 'config');
    }
    if (this.baseUrl === '') throw new AiClientError('No AI base URL is configured', 'config');
    let parsed: URL;
    try {
      parsed = new URL(this.baseUrl);
    } catch {
      throw new AiClientError('The AI base URL is not a valid URL', 'config');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AiClientError('The AI base URL must use http:// or https://', 'config');
    }
  }

  private mapTransportError(err: unknown): AiClientError {
    if (isAbortLike(err)) return new AiClientError(`AI request timed out after ${this.timeoutMs}ms`, 'timeout');
    const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown network error';
    const detail = makeSnippet(rawMessage, this.apiKey, 200);
    return new AiClientError(`AI provider network error${detail !== '' ? `: ${detail}` : ''}`, 'network');
  }

  private async mapHttpError(response: Response): Promise<AiClientError> {
    let rawText = '';
    try {
      rawText = await readResponseText(response, (err) => this.mapTransportError(err));
    } catch (err) {
      if (err instanceof AiClientError) throw err;
      rawText = '';
    }
    return buildHttpError(response.status, extractProviderError(rawText, this.apiKey));
  }

  /**
   * Sends an OpenAI-compatible chat completion request. The API key (when present) is sent
   * only in the Authorization header and is never logged or included in error messages.
   */
  async chat(
    messages: AiMessage[],
    opts: { temperature?: number; maxTokens?: number; responseFormat?: 'json_object' } = {},
  ): Promise<AiResult> {
    this.validateConfig();
    const url = `${this.baseUrl}/chat/completions`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const temperature = opts.temperature ?? this.temperature ?? DEFAULT_TEMPERATURE;
    const maxTokens = opts.maxTokens ?? this.maxTokens;
    const body: Record<string, unknown> = {
      model: this.model,
      messages: messages.map((message) => ({ role: message.role, content: message.content })),
      temperature,
    };
    if (maxTokens !== undefined) body.max_tokens = maxTokens;
    if (opts.responseFormat === 'json_object') body.response_format = { type: 'json_object' };

    const fetchFn = this.fetchImpl ?? fetch;
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: createTimeoutSignal(this.timeoutMs),
      });
    } catch (err) {
      throw this.mapTransportError(err);
    }

    if (!response.ok) throw await this.mapHttpError(response);

    const text = await readResponseText(response, (err) => this.mapTransportError(err));
    if (text.trim() === '') {
      throw new AiClientError('AI provider returned an empty response body', 'parse', response.status);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      const detail = makeSnippet(text, this.apiKey);
      throw new AiClientError(
        `AI provider returned a non-JSON response (HTTP ${response.status})${detail !== '' ? `: ${detail}` : ''}`,
        'parse',
        response.status,
      );
    }
    return parseChatCompletion(payload, this.model);
  }

  /**
   * Requests a JSON response and validates it against `schema`. Falls back to a request
   * without `response_format` if the provider rejects JSON mode with HTTP 400, and performs
   * at most one repair attempt (re-sending the raw invalid output plus a correction
   * instruction) when parsing or schema validation fails. `usage` is from the final call.
   */
  async chatJSON<T>(
    messages: AiMessage[],
    schema: ZodType<T>,
    opts: { temperature?: number; maxTokens?: number } = {},
  ): Promise<{ data: T; raw: string; usage?: AiUsage }> {
    this.validateConfig();
    let preferJsonFormat = true;
    const callOpts = { temperature: opts.temperature, maxTokens: opts.maxTokens };
    const complete = async (conversation: AiMessage[]): Promise<AiResult> => {
      if (preferJsonFormat) {
        try {
          return await this.chat(conversation, { ...callOpts, responseFormat: 'json_object' });
        } catch (err) {
          if (err instanceof AiClientError && isUnsupportedResponseFormatError(err)) {
            preferJsonFormat = false;
          } else {
            throw err;
          }
        }
      }
      return this.chat(conversation, callOpts);
    };

    const first = await complete(messages);
    const firstOutcome = parseAndValidate(first.text, schema);
    if (firstOutcome.ok) {
      return { data: firstOutcome.data, raw: first.text, ...(first.usage ? { usage: first.usage } : {}) };
    }

    // Exactly one repair attempt: show the model its raw output and ask again.
    const repairConversation: AiMessage[] = [
      ...messages,
      { role: 'assistant', content: first.text },
      { role: 'user', content: JSON_REPAIR_INSTRUCTION },
    ];
    const repaired = await complete(repairConversation);
    const secondOutcome = parseAndValidate(repaired.text, schema);
    if (secondOutcome.ok) {
      return { data: secondOutcome.data, raw: repaired.text, ...(repaired.usage ? { usage: repaired.usage } : {}) };
    }

    const reason =
      secondOutcome.code === 'parse'
        ? `AI response was not valid JSON after one repair attempt: ${secondOutcome.message}`
        : `AI response did not match the expected schema after one repair attempt: ${secondOutcome.message}`;
    throw new AiClientError(reason, secondOutcome.code);
  }

  /** Checks connectivity/auth via `GET {baseUrl}/models`. Never throws. */
  async testConnection(): Promise<{ ok: true; models?: string[] } | { ok: false; error: string }> {
    try {
      this.validateConfig();
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid AI configuration' };
    }

    const url = `${this.baseUrl}/models`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    const fetchFn = this.fetchImpl ?? fetch;

    let response: Response;
    try {
      response = await fetchFn(url, { method: 'GET', headers, signal: createTimeoutSignal(this.timeoutMs) });
    } catch (err) {
      return { ok: false, error: this.mapTransportError(err).message };
    }

    let text = '';
    try {
      text = await readResponseText(response, (err) => this.mapTransportError(err));
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not read the AI provider response' };
    }

    if (!response.ok) {
      return { ok: false, error: buildHttpError(response.status, extractProviderError(text, this.apiKey)).message };
    }

    try {
      const payload: unknown = JSON.parse(text);
      const models = extractModelIds(payload);
      if (models !== undefined) return { ok: true, models };
      return { ok: true };
    } catch {
      // A 2xx response with a non-JSON body still proves the endpoint is reachable.
      return { ok: true };
    }
  }
}

