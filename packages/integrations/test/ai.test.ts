import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AiClient, AiClientError, defaultAiBaseUrl, type AiConfig, type AiMessage } from '../src/index';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type FetchMock = ReturnType<typeof vi.fn<FetchLike>>;

const SECRET = 'sk-test-secret-key-1234567890';
const answerSchema = z.object({ answer: z.number(), tags: z.array(z.string()).optional() });

function jsonResponse(
  body: unknown,
  init: { status?: number; statusText?: string; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    statusText: init.statusText ?? '',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });
}

function completion(content: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    model: 'deepseek-v4.1-flash',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    ...extra,
  };
}

function withUsage(
  payload: Record<string, unknown>,
  prompt: number,
  completionTokens: number,
  total: number,
): Record<string, unknown> {
  return { ...payload, usage: { prompt_tokens: prompt, completion_tokens: completionTokens, total_tokens: total } };
}

function mockFetch(handler: FetchLike): FetchMock {
  return vi.fn<FetchLike>(handler);
}

function makeClient(fetchMock: FetchMock, overrides: Partial<AiConfig> = {}): AiClient {
  return new AiClient({
    provider: 'opencode-go',
    model: 'deepseek-v4.1-flash',
    fetchImpl: fetchMock as unknown as typeof fetch,
    ...overrides,
  });
}

interface CallInfo {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: Record<string, unknown> | undefined;
  signal: AbortSignal | undefined;
}

function callInfo(fetchMock: FetchMock, index = 0): CallInfo {
  const call = fetchMock.mock.calls[index];
  if (!call) throw new Error(`fetch call ${index} was not made`);
  const [input, init] = call;
  return {
    url: String(input),
    method: init?.method,
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    signal: init?.signal ?? undefined,
  };
}

async function captureAiError(promise: Promise<unknown>): Promise<AiClientError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof AiClientError) return err;
    throw err;
  }
  throw new Error('Expected the promise to reject with AiClientError');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('defaultAiBaseUrl', () => {
  it('returns the documented defaults for each provider and rejects unknown providers', () => {
    expect(defaultAiBaseUrl('opencode-go')).toBe('http://localhost:8080/v1');
    expect(defaultAiBaseUrl('opencode-console')).toBe('https://opencode.ai/inference/openai/v1');
    expect(defaultAiBaseUrl('openai-compatible')).toBe('https://api.openai.com/v1');
    expect(defaultAiBaseUrl('ollama')).toBe('http://localhost:11434/v1');

    expect(() => defaultAiBaseUrl('bogus' as never)).toThrowError(AiClientError);
    try {
      defaultAiBaseUrl('bogus' as never);
    } catch (err) {
      expect((err as AiClientError).code).toBe('config');
    }
  });
});

describe('AiClient.chat', () => {
  it('sends an OpenAI-compatible request with default temperature, maps content and usage, and omits auth when no key is set', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(withUsage(completion('Hello there'), 12, 5, 17)));
    const client = makeClient(fetchMock);
    const messages: AiMessage[] = [
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hi' },
    ];

    const result = await client.chat(messages);
    expect(result).toEqual({
      text: 'Hello there',
      usage: { promptTokens: 12, completionTokens: 5, totalTokens: 17 },
      model: 'deepseek-v4.1-flash',
    });

    const call = callInfo(fetchMock);
    expect(call.url).toBe('http://localhost:8080/v1/chat/completions');
    expect(call.method).toBe('POST');
    expect(call.headers.get('content-type')).toBe('application/json');
    expect(call.headers.get('accept')).toBe('application/json');
    expect(call.headers.get('authorization')).toBeNull();
    expect(call.body).toEqual({
      model: 'deepseek-v4.1-flash',
      messages,
      temperature: 0.3,
    });
    expect(call.body).not.toHaveProperty('max_tokens');
    expect(call.body).not.toHaveProperty('response_format');
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends Bearer auth for keyed providers, honors temperature/maxTokens overrides including 0, and maps response model', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(completion('ok', { model: 'gpt-x' })));
    const client = makeClient(fetchMock, {
      provider: 'openai-compatible',
      apiKey: SECRET,
      model: 'gpt-x',
      temperature: 0.7,
      maxTokens: 512,
    });

    const result = await client.chat([{ role: 'user', content: 'hi' }], { temperature: 0, maxTokens: 64 });
    expect(result).toEqual({ text: 'ok', model: 'gpt-x' });
    expect(result.usage).toBeUndefined();

    const call = callInfo(fetchMock);
    expect(call.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(call.method).toBe('POST');
    expect(call.headers.get('authorization')).toBe(`Bearer ${SECRET}`);
    expect(call.body).toMatchObject({ model: 'gpt-x', temperature: 0, max_tokens: 64 });
    expect(call.body?.messages).toEqual([{ role: 'user', content: 'hi' }]);
    // The key is only in the Authorization header, never in the URL or request body.
    expect(call.url).not.toContain(SECRET);
    expect(JSON.stringify(call.body)).not.toContain(SECRET);
  });

  it('uses config temperature and maxTokens defaults, then falls back to 0.3', async () => {
    const withConfigFetch = mockFetch(async () => jsonResponse(completion('ok')));
    const withConfig = makeClient(withConfigFetch, { temperature: 0.2, maxTokens: 256 });
    await withConfig.chat([{ role: 'user', content: 'hi' }]);
    expect(callInfo(withConfigFetch).body).toMatchObject({ temperature: 0.2, max_tokens: 256 });

    const explicitZeroFetch = mockFetch(async () => jsonResponse(completion('ok')));
    const explicitZero = makeClient(explicitZeroFetch, { temperature: 0 });
    await explicitZero.chat([{ role: 'user', content: 'hi' }]);
    expect(callInfo(explicitZeroFetch).body?.temperature).toBe(0);
  });

  it('uses the documented default base URLs for opencode-console and ollama and normalizes custom base URLs', async () => {
    const consoleFetch = mockFetch(async () => jsonResponse(completion('ok')));
    const consoleClient = makeClient(consoleFetch, { provider: 'opencode-console', apiKey: SECRET, model: 'm' });
    await consoleClient.chat([{ role: 'user', content: 'hi' }]);
    expect(callInfo(consoleFetch).url).toBe('https://opencode.ai/inference/openai/v1/chat/completions');
    expect(callInfo(consoleFetch).headers.get('authorization')).toBe(`Bearer ${SECRET}`);

    const ollamaFetch = mockFetch(async () => jsonResponse(completion('ok')));
    const ollamaClient = makeClient(ollamaFetch, { provider: 'ollama', model: 'llama3' });
    await ollamaClient.chat([{ role: 'user', content: 'hi' }]);
    expect(callInfo(ollamaFetch).url).toBe('http://localhost:11434/v1/chat/completions');
    expect(callInfo(ollamaFetch).headers.get('authorization')).toBeNull();

    const trailingSlashFetch = mockFetch(async () => jsonResponse(completion('ok')));
    await makeClient(trailingSlashFetch, { provider: 'ollama', model: 'm', baseUrl: 'http://gateway.local:8080/v1///' }).chat([
      { role: 'user', content: 'hi' },
    ]);
    expect(callInfo(trailingSlashFetch).url).toBe('http://gateway.local:8080/v1/chat/completions');

    const fullEndpointFetch = mockFetch(async () => jsonResponse(completion('ok')));
    await makeClient(fullEndpointFetch, {
      provider: 'ollama',
      model: 'm',
      baseUrl: 'http://gateway.local:8080/v1/chat/completions/',
    }).chat([{ role: 'user', content: 'hi' }]);
    expect(callInfo(fullEndpointFetch).url).toBe('http://gateway.local:8080/v1/chat/completions');
  });

  it('requires an API key for openai-compatible/opencode-console at request time (not in the constructor) but not for opencode-go/ollama', async () => {
    for (const provider of ['openai-compatible', 'opencode-console'] as const) {
      const fetchMock = mockFetch(async () => jsonResponse(completion('should not happen')));
      // Constructing without a key must not throw so incomplete settings can be saved.
      const client = new AiClient({ provider, model: 'm', fetchImpl: fetchMock as unknown as typeof fetch });

      const err = await captureAiError(client.chat([{ role: 'user', content: 'hi' }]));
      expect(err).toBeInstanceOf(AiClientError);
      expect(err.code).toBe('config');
      expect(err.message).toMatch(/API key/);

      const jsonErr = await captureAiError(client.chatJSON([{ role: 'user', content: 'hi' }], answerSchema));
      expect(jsonErr.code).toBe('config');

      const whitespaceClient = new AiClient({
        provider,
        model: 'm',
        apiKey: '   ',
        fetchImpl: fetchMock as unknown as typeof fetch,
      });
      expect((await captureAiError(whitespaceClient.chat([{ role: 'user', content: 'hi' }]))).code).toBe('config');

      const connection = await client.testConnection();
      expect(connection.ok).toBe(false);
      if (!connection.ok) expect(connection.error).toMatch(/API key/);
      expect(fetchMock).not.toHaveBeenCalled();
    }

    for (const provider of ['opencode-go', 'ollama'] as const) {
      const fetchMock = mockFetch(async () => jsonResponse(completion('ok')));
      const client = new AiClient({ provider, model: 'm', fetchImpl: fetchMock as unknown as typeof fetch });
      expect((await client.chat([{ role: 'user', content: 'hi' }])).text).toBe('ok');
      expect(callInfo(fetchMock).headers.get('authorization')).toBeNull();
    }
  });

  it('reports empty model and invalid base URL as config errors at request time', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(completion('x')));
    const noModel = new AiClient({ provider: 'ollama', model: '   ', fetchImpl: fetchMock as unknown as typeof fetch });
    const modelErr = await captureAiError(noModel.chat([{ role: 'user', content: 'hi' }]));
    expect(modelErr.code).toBe('config');
    expect(modelErr.message).toMatch(/model/i);
    const noModelConnection = await noModel.testConnection();
    expect(noModelConnection.ok).toBe(false);
    if (!noModelConnection.ok) expect(noModelConnection.error).toMatch(/model/i);

    const ftpClient = new AiClient({
      provider: 'ollama',
      model: 'm',
      baseUrl: 'ftp://example.test/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect((await captureAiError(ftpClient.chat([{ role: 'user', content: 'hi' }]))).code).toBe('config');
    const badProtocolConnection = await ftpClient.testConnection();
    expect(badProtocolConnection.ok).toBe(false);

    const malformedClient = new AiClient({
      provider: 'ollama',
      model: 'm',
      baseUrl: 'not a url',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect((await captureAiError(malformedClient.chat([{ role: 'user', content: 'hi' }]))).code).toBe('config');

    // An unknown provider is also a request-time config error.
    const unknownClient = new AiClient({
      provider: 'bogus' as never,
      model: 'm',
      baseUrl: 'http://localhost:1/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect((await captureAiError(unknownClient.chat([{ role: 'user', content: 'hi' }]))).code).toBe('config');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 401/403 to auth, 429 to rate_limit, and other statuses to http, without leaking the API key', async () => {
    const authFetch = mockFetch(async () =>
      jsonResponse({ error: { message: `Incorrect API key provided: ${SECRET}`, type: 'invalid_request_error' } }, { status: 401 }),
    );
    const authError = await captureAiError(
      makeClient(authFetch, { provider: 'openai-compatible', apiKey: SECRET, model: 'm' }).chat([{ role: 'user', content: 'hi' }]),
    );
    expect(authError).toBeInstanceOf(AiClientError);
    expect(authError.code).toBe('auth');
    expect(authError.status).toBe(401);
    expect(authError.message).toMatch(/authentication failed/i);
    expect(authError.message).toContain('HTTP 401');
    expect(authError.message).toContain('[REDACTED]');
    expect(authError.message).not.toContain(SECRET);

    const forbiddenFetch = mockFetch(async () => jsonResponse({ error: 'forbidden' }, { status: 403 }));
    const forbiddenError = await captureAiError(makeClient(forbiddenFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(forbiddenError.code).toBe('auth');
    expect(forbiddenError.status).toBe(403);

    const rateFetch = mockFetch(async () =>
      jsonResponse({ error: { message: 'Rate limit reached for requests', type: 'rate_limit_error' } }, { status: 429 }),
    );
    const rateError = await captureAiError(makeClient(rateFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(rateError.code).toBe('rate_limit');
    expect(rateError.status).toBe(429);
    expect(rateError.message).toMatch(/rate limit/i);
    expect(rateError.message).toContain('HTTP 429');
    expect(rateError.message).toContain('Rate limit reached for requests');

    const httpFetch = mockFetch(async () => textResponse('upstream exploded', 500));
    const httpError = await captureAiError(makeClient(httpFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(httpError.code).toBe('http');
    expect(httpError.status).toBe(500);
    expect(httpError.message).toContain('HTTP 500');
    expect(httpError.message).toContain('upstream exploded');

    // 400 without any response_format/json-mode mention is a normal HTTP error (not retried).
    const badRequestFetch = mockFetch(async () => jsonResponse({ error: { message: 'context length exceeded' } }, { status: 400 }));
    const badRequestError = await captureAiError(makeClient(badRequestFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(badRequestError.code).toBe('http');
    expect(badRequestError.status).toBe(400);
    expect(badRequestFetch).toHaveBeenCalledTimes(1);
  });

  it('maps network errors, timeouts and abort errors to typed AiClientErrors', async () => {
    const networkFetch = mockFetch(async () => {
      throw new TypeError(`fetch failed with key ${SECRET}`);
    });
    const networkError = await captureAiError(
      makeClient(networkFetch, { provider: 'openai-compatible', apiKey: SECRET, model: 'm' }).chat([{ role: 'user', content: 'hi' }]),
    );
    expect(networkError.code).toBe('network');
    expect(networkError.message).toMatch(/network error/i);
    expect(networkError.message).not.toContain(SECRET);
    expect(networkError.status).toBeUndefined();

    const timeoutFetch = mockFetch(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    const timeoutError = await captureAiError(makeClient(timeoutFetch, { timeoutMs: 4321 }).chat([{ role: 'user', content: 'hi' }]));
    expect(timeoutError.code).toBe('timeout');
    expect(timeoutError.message).toMatch(/timed out/i);
    expect(timeoutError.message).toContain('4321ms');

    const abortFetch = mockFetch(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    const abortError = await captureAiError(makeClient(abortFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(abortError.code).toBe('timeout');
    expect(abortError.message).toMatch(/timed out/i);

    // The configured timeoutMs is wired through AbortSignal.timeout (default is 60s).
    const signals: AbortSignal[] = [];
    const okFetch = mockFetch(async (_input, init) => {
      if (init?.signal) signals.push(init.signal);
      return jsonResponse(completion('ok'));
    });
    await makeClient(okFetch, { timeoutMs: 25 }).chat([{ role: 'user', content: 'hi' }]);
    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0].aborted).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(signals[0].aborted).toBe(true);
    expect((signals[0].reason as { name?: string } | undefined)?.name).toBe('TimeoutError');
  });

  it('handles response-shape edge cases: non-JSON body, empty body, missing choices and content parts', async () => {
    const htmlFetch = mockFetch(async () => textResponse('<html>oops</html>'));
    const htmlError = await captureAiError(makeClient(htmlFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(htmlError.code).toBe('parse');
    expect(htmlError.status).toBe(200);
    expect(htmlError.message).toMatch(/non-JSON/);

    const emptyFetch = mockFetch(async () => new Response('', { status: 200 }));
    const emptyError = await captureAiError(makeClient(emptyFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(emptyError.code).toBe('parse');
    expect(emptyError.message).toMatch(/empty response/i);

    const noChoicesFetch = mockFetch(async () => jsonResponse({ id: 'x', choices: [] }));
    const noChoicesError = await captureAiError(makeClient(noChoicesFetch).chat([{ role: 'user', content: 'hi' }]));
    expect(noChoicesError.code).toBe('parse');
    expect(noChoicesError.message).toMatch(/choices/i);

    const partsFetch = mockFetch(async () =>
      jsonResponse({
        choices: [
          {
            message: {
              role: 'assistant',
              content: [
                { type: 'text', text: 'Hel' },
                { type: 'text', text: 'lo' },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
      }),
    );
    const partsResult = await makeClient(partsFetch).chat([{ role: 'user', content: 'hi' }]);
    expect(partsResult).toEqual({
      text: 'Hello',
      model: 'deepseek-v4.1-flash',
      usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 },
    });

    // A minimal Response-like double that only implements json() still works.
    const jsonOnlyFetch = mockFetch(async () =>
      ({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        json: async () => withUsage(completion('json only'), 4, 2, 6),
      }) as unknown as Response,
    );
    const jsonOnlyResult = await makeClient(jsonOnlyFetch).chat([{ role: 'user', content: 'hi' }]);
    expect(jsonOnlyResult).toEqual({
      text: 'json only',
      usage: { promptTokens: 4, completionTokens: 2, totalTokens: 6 },
      model: 'deepseek-v4.1-flash',
    });
  });
});

describe('AiClient.chatJSON', () => {
  it('parses plain JSON and returns data, raw text and usage with response_format requested', async () => {
    const fetchMock = mockFetch(async () =>
      jsonResponse(withUsage(completion('{"answer": 42, "tags": ["a", "b"]}'), 20, 8, 28)),
    );
    const result = await makeClient(fetchMock).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema, {
      temperature: 0.1,
      maxTokens: 50,
    });

    expect(result.data).toEqual({ answer: 42, tags: ['a', 'b'] });
    expect(result.raw).toBe('{"answer": 42, "tags": ["a", "b"]}');
    expect(result.usage).toEqual({ promptTokens: 20, completionTokens: 8, totalTokens: 28 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const call = callInfo(fetchMock);
    expect(call.url).toBe('http://localhost:8080/v1/chat/completions');
    expect(call.body?.response_format).toEqual({ type: 'json_object' });
    expect(call.body?.temperature).toBe(0.1);
    expect(call.body?.max_tokens).toBe(50);
    expect(call.body?.model).toBe('deepseek-v4.1-flash');
  });

  it('extracts JSON from markdown fences, surrounding prose, inline fences and root arrays', async () => {
    // Fully fenced JSON.
    const fencedRaw = '```json\n{"answer": 7}\n```';
    const fencedFetch = mockFetch(async () => jsonResponse(completion(fencedRaw)));
    const fenced = await makeClient(fencedFetch).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(fenced.data).toEqual({ answer: 7 });
    expect(fenced.raw).toBe(fencedRaw);
    expect(fenced.usage).toBeUndefined();
    expect(fencedFetch).toHaveBeenCalledTimes(1);

    // Prose around a bare fence, with braces inside JSON string values.
    const prose =
      'Sure! Here is the result:\n```\n{"answer": 9, "tags": ["a}b", "{c"]}\n```\nLet me know if you need more.';
    const proseFetch = mockFetch(async () => jsonResponse(completion(prose)));
    const proseResult = await makeClient(proseFetch).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(proseResult.data).toEqual({ answer: 9, tags: ['a}b', '{c'] });
    expect(proseResult.raw).toBe(prose);

    // Inline fence without newlines.
    const inlineRaw = '```json {"answer": 5} ```';
    const inlineFetch = mockFetch(async () => jsonResponse(completion(inlineRaw)));
    const inlineResult = await makeClient(inlineFetch).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(inlineResult.data).toEqual({ answer: 5 });

    // Root-level array wrapped in prose, validated against a z.array schema.
    const arrayFetch = mockFetch(async () => jsonResponse(completion('Here you go: [1, 2, 3] done')));
    const arrayResult = await makeClient(arrayFetch).chatJSON([{ role: 'user', content: 'Return list' }], z.array(z.number()));
    expect(arrayResult.data).toEqual([1, 2, 3]);
    expect(arrayResult.raw).toBe('Here you go: [1, 2, 3] done');

    // Plain unfenced JSON with trailing prose.
    const trailingFetch = mockFetch(async () => jsonResponse(completion('Result: {"answer": 11} — done.')));
    const trailing = await makeClient(trailingFetch).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(trailing.data).toEqual({ answer: 11 });
  });

  it('retries without response_format when the provider rejects JSON mode with HTTP 400', async () => {
    const fetchMock = vi.fn<FetchLike>();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { message: 'response_format json_object is not supported by this model', type: 'invalid_request_error' } },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(jsonResponse(withUsage(completion('{"answer": 1}'), 10, 4, 14)));

    const result = await makeClient(fetchMock).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema, {
      temperature: 0.2,
      maxTokens: 100,
    });
    expect(result.data).toEqual({ answer: 1 });
    expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 4, totalTokens: 14 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect(callInfo(fetchMock, 0).body?.response_format).toEqual({ type: 'json_object' });
    const second = callInfo(fetchMock, 1);
    expect(second.body).not.toHaveProperty('response_format');
    expect(second.body).toMatchObject({ model: 'deepseek-v4.1-flash', temperature: 0.2, max_tokens: 100 });
    expect(second.body?.messages).toEqual([{ role: 'user', content: 'Return JSON' }]);

    // "json mode" wording is recognized as well.
    const modeFetch = vi.fn<FetchLike>();
    modeFetch
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'This model does not support JSON mode' } }, { status: 400 }))
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": 2}')));
    const modeResult = await makeClient(modeFetch).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(modeResult.data).toEqual({ answer: 2 });
    expect(modeFetch).toHaveBeenCalledTimes(2);
    expect(callInfo(modeFetch, 1).body).not.toHaveProperty('response_format');
  });

  it('performs exactly one repair attempt after a parse failure using the raw output and correction instruction', async () => {
    const fetchMock = vi.fn<FetchLike>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(withUsage(completion('not json at all'), 11, 3, 14)))
      .mockResolvedValueOnce(jsonResponse(withUsage(completion('{"answer": 7}'), 21, 5, 26)));
    const messages: AiMessage[] = [
      { role: 'system', content: 'Be precise.' },
      { role: 'user', content: 'Return JSON' },
    ];

    const result = await makeClient(fetchMock).chatJSON(messages, answerSchema);
    expect(result.data).toEqual({ answer: 7 });
    expect(result.raw).toBe('{"answer": 7}');
    expect(result.usage).toEqual({ promptTokens: 21, completionTokens: 5, totalTokens: 26 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect(callInfo(fetchMock, 0).body?.response_format).toEqual({ type: 'json_object' });
    const repairCall = callInfo(fetchMock, 1);
    expect(repairCall.body?.response_format).toEqual({ type: 'json_object' });
    const repairMessages = repairCall.body?.messages as AiMessage[];
    expect(repairMessages).toHaveLength(4);
    expect(repairMessages.slice(0, 2)).toEqual(messages);
    expect(repairMessages[2]).toEqual({ role: 'assistant', content: 'not json at all' });
    expect(repairMessages[3].role).toBe('user');
    expect(repairMessages[3].content).toContain('Your previous response was invalid');
    expect(repairMessages[3].content).toContain('Return only JSON matching the required schema');
  });

  it('repairs a schema validation failure by re-prompting with the invalid JSON', async () => {
    const fetchMock = vi.fn<FetchLike>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": "forty-two"}')))
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": 42}')));

    const result = await makeClient(fetchMock).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(result.data).toEqual({ answer: 42 });
    expect(result.raw).toBe('{"answer": 42}');
    expect(result.usage).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const repairMessages = callInfo(fetchMock, 1).body?.messages as AiMessage[];
    expect(repairMessages).toHaveLength(3);
    expect(repairMessages[1]).toEqual({ role: 'assistant', content: '{"answer": "forty-two"}' });
    expect(repairMessages[2].role).toBe('user');
    expect(repairMessages[2].content).toContain('Your previous response was invalid');
    expect(repairMessages[2].content).toContain('Return only JSON matching the required schema');
  });

  it('keeps the no-response_format fallback during the repair attempt', async () => {
    const fetchMock = vi.fn<FetchLike>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'response_format is not supported' } }, { status: 400 }))
      .mockResolvedValueOnce(jsonResponse(completion('oops not json')))
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": 3}')));

    const result = await makeClient(fetchMock).chatJSON([{ role: 'user', content: 'Return JSON' }], answerSchema);
    expect(result.data).toEqual({ answer: 3 });
    expect(result.raw).toBe('{"answer": 3}');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(callInfo(fetchMock, 0).body?.response_format).toEqual({ type: 'json_object' });
    expect(callInfo(fetchMock, 1).body).not.toHaveProperty('response_format');
    expect(callInfo(fetchMock, 2).body).not.toHaveProperty('response_format');
    const repairMessages = callInfo(fetchMock, 2).body?.messages as AiMessage[];
    expect(repairMessages[1]).toEqual({ role: 'assistant', content: 'oops not json' });
    expect(repairMessages[2].role).toBe('user');
  });

  it('throws validation or parse AiClientError when the single repair attempt also fails', async () => {
    const invalidFetch = vi.fn<FetchLike>();
    invalidFetch
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": "nope"}')))
      .mockResolvedValueOnce(jsonResponse(completion('{"answer": "still wrong"}')));
    const validationError = await captureAiError(
      makeClient(invalidFetch).chatJSON([{ role: 'user', content: 'x' }], answerSchema),
    );
    expect(validationError).toBeInstanceOf(AiClientError);
    expect(validationError.code).toBe('validation');
    expect(validationError.message).toMatch(/expected schema/i);
    expect(validationError.message).toContain('after one repair attempt');
    expect(validationError.message).toContain('answer');
    expect(invalidFetch).toHaveBeenCalledTimes(2);

    const parseFetch = vi.fn<FetchLike>();
    parseFetch
      .mockResolvedValueOnce(jsonResponse(completion('I cannot do JSON')))
      .mockResolvedValueOnce(jsonResponse(completion('Still prose, sorry.')));
    const parseError = await captureAiError(makeClient(parseFetch).chatJSON([{ role: 'user', content: 'x' }], answerSchema));
    expect(parseError).toBeInstanceOf(AiClientError);
    expect(parseError.code).toBe('parse');
    expect(parseError.message).toMatch(/not valid JSON/i);
    expect(parseError.message).toContain('after one repair attempt');
    expect(parseFetch).toHaveBeenCalledTimes(2);
  });
});

describe('AiClient.testConnection', () => {
  it('lists model ids from GET {baseUrl}/models and sends auth only in the header', async () => {
    const fetchMock = mockFetch(async () =>
      jsonResponse({
        object: 'list',
        data: [
          { id: 'deepseek-v4.1-flash', object: 'model' },
          { id: 'gpt-4o-mini', object: 'model' },
        ],
      }),
    );
    const client = makeClient(fetchMock, { provider: 'openai-compatible', apiKey: SECRET, model: 'gpt-x' });

    expect(await client.testConnection()).toEqual({ ok: true, models: ['deepseek-v4.1-flash', 'gpt-4o-mini'] });
    const call = callInfo(fetchMock);
    expect(call.url).toBe('https://api.openai.com/v1/models');
    expect(call.method).toBe('GET');
    expect(call.headers.get('authorization')).toBe(`Bearer ${SECRET}`);
    expect(call.body).toBeUndefined();
    expect(call.url).not.toContain(SECRET);
  });

  it('returns ok without models when a 2xx body is not a model list', async () => {
    expect(await makeClient(mockFetch(async () => jsonResponse({ object: 'list', data: 'nope' }))).testConnection()).toEqual({
      ok: true,
    });
    expect(await makeClient(mockFetch(async () => textResponse('OK'))).testConnection()).toEqual({ ok: true });
    expect(await makeClient(mockFetch(async () => jsonResponse({ data: [] }))).testConnection()).toEqual({
      ok: true,
      models: [],
    });
  });

  it('returns structured failures for auth, rate limit, http, network and timeout errors without throwing', async () => {
    const auth = await makeClient(
      mockFetch(async () => jsonResponse({ error: { message: `Incorrect API key provided: ${SECRET}` } }, { status: 401 })),
      { provider: 'openai-compatible', apiKey: SECRET, model: 'm' },
    ).testConnection();
    expect(auth.ok).toBe(false);
    if (!auth.ok) {
      expect(auth.error).toMatch(/authentication failed/i);
      expect(auth.error).toContain('HTTP 401');
      expect(auth.error).not.toContain(SECRET);
    }

    const rate = await makeClient(mockFetch(async () => jsonResponse({ error: 'slow down' }, { status: 429 }))).testConnection();
    expect(rate.ok).toBe(false);
    if (!rate.ok) {
      expect(rate.error).toMatch(/rate limit/i);
      expect(rate.error).toContain('slow down');
    }

    const server = await makeClient(mockFetch(async () => textResponse('server exploded', 500))).testConnection();
    expect(server.ok).toBe(false);
    if (!server.ok) {
      expect(server.error).toContain('HTTP 500');
      expect(server.error).toContain('server exploded');
    }

    const network = await makeClient(
      mockFetch(async () => {
        throw new TypeError(`connection refused ${SECRET}`);
      }),
      { provider: 'openai-compatible', apiKey: SECRET, model: 'm' },
    ).testConnection();
    expect(network.ok).toBe(false);
    if (!network.ok) {
      expect(network.error).toMatch(/network error/i);
      expect(network.error).not.toContain(SECRET);
    }

    const timeout = await makeClient(
      mockFetch(async () => {
        throw new DOMException('timeout', 'TimeoutError');
      }),
      { timeoutMs: 4321 },
    ).testConnection();
    expect(timeout.ok).toBe(false);
    if (!timeout.ok) {
      expect(timeout.error).toMatch(/timed out/i);
      expect(timeout.error).toContain('4321ms');
    }
  });
});

describe('AiClient secret handling and fetch fallback', () => {
  it('never writes API keys to the console when requests fail', async () => {
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => {}),
      vi.spyOn(console, 'info').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'debug').mockImplementation(() => {}),
    ];
    const keyed = { provider: 'openai-compatible' as const, apiKey: SECRET, model: 'm' };

    const authClient = makeClient(
      mockFetch(async () => jsonResponse({ error: { message: `Invalid key ${SECRET}` } }, { status: 401 })),
      keyed,
    );
    const authError = await captureAiError(authClient.chat([{ role: 'user', content: 'hi' }]));
    expect(authError.message).not.toContain(SECRET);
    await authClient.testConnection();

    const networkClient = makeClient(
      mockFetch(async () => {
        throw new TypeError(`boom ${SECRET}`);
      }),
      keyed,
    );
    const networkError = await captureAiError(networkClient.chat([{ role: 'user', content: 'hi' }]));
    expect(networkError.message).not.toContain(SECRET);
    await networkClient.testConnection();

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('falls back to the global fetch when fetchImpl is not supplied', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(completion('from global')));
    const client = new AiClient({ provider: 'ollama', model: 'llama3' });
    const result = await client.chat([{ role: 'user', content: 'hi' }]);
    expect(result.text).toBe('from global');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe('http://localhost:11434/v1/chat/completions');
  });
});
