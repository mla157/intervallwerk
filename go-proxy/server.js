'use strict';

/**
 * go-proxy - small, dependency-free reverse proxy in front of an
 * OpenAI-compatible inference endpoint (OpenCode Go by default).
 *
 * The app speaks plain OpenAI Chat Completions / Models to this proxy:
 *
 *   app -> http://go-proxy:8080/v1/... -> UPSTREAM/...
 *
 * On the way through, the proxy:
 *   - forwards /v1/... paths to UPSTREAM with the /v1 prefix stripped
 *     (e.g. /v1/chat/completions -> .../openai/v1/chat/completions),
 *   - preserves the caller's Authorization header (the API key arrives per
 *     request from the app and is never stored here),
 *   - replaces User-Agent with an honest client identifier, and
 *   - adds a stable x-opencode-session header.
 *
 * It deliberately does not log request bodies, headers or query strings.
 *
 * Node >= 22 (uses the built-in fetch / Web Streams).
 */

const http = require('node:http');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const DEFAULT_PORT = 8080;
const DEFAULT_UPSTREAM = 'https://opencode.ai/inference/go/openai/v1';
const DEFAULT_SESSION_ID = 'ses_intervals_ai_coach_01';
const DEFAULT_USER_AGENT = 'intervals-ai-coach-proxy/0.1';
const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_UPSTREAM_TIMEOUT_MS = 120000; // 120 s
const MAX_URL_LENGTH = 8192;

const FORWARD_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);

// RFC 7230 hop-by-hop headers (plus the legacy ones still seen in the wild).
const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

// Incoming headers that are never forwarded as-is. Authorization is kept and
// passed through unchanged; everything in this set is either hop-by-hop,
// recomputed by fetch, replaced below, or an internal deployment detail the
// upstream has no business seeing.
const STRIP_REQUEST_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  'host',
  'content-length',
  'expect',
  'accept-encoding',
  'user-agent',
  'x-opencode-session',
  'cookie',
  'origin',
  'referer',
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-real-ip',
]);

// fetch() transparently decompresses gzip/br/deflate responses, so the
// upstream content-encoding and content-length no longer describe the bytes we
// stream to the client. transfer-encoding and friends are hop-by-hop and are
// re-applied by Node's HTTP server. Content-Type, status, rate-limit headers,
// SSE framing, etc. are passed through untouched.
const STRIP_RESPONSE_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  'content-encoding',
  'content-length',
]);

function failStartup(message) {
  console.error(`[go-proxy] configuration error: ${message}`);
  process.exit(1);
}

function readPositiveIntEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = raw.trim();
  if (!/^\d+$/.test(value)) failStartup(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    failStartup(`${name} must be a positive integer`);
  }
  return parsed;
}

function readHeaderEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = raw.trim();
  // Header values must be single-line printable ASCII (no CR/LF injection).
  if (!/^[\x20-\x7e]+$/.test(value)) {
    failStartup(`${name} must contain only printable ASCII characters`);
  }
  return value;
}

function parseUpstream(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    failStartup('UPSTREAM must be a valid absolute URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    failStartup('UPSTREAM must use http:// or https://');
  }
  if (url.username !== '' || url.password !== '') {
    failStartup('UPSTREAM must not contain credentials; API keys are sent in the Authorization header');
  }
  if (url.search !== '' || url.hash !== '') {
    failStartup('UPSTREAM must not contain a query string or fragment');
  }
  const pathname = url.pathname.replace(/\/+$/, '');
  return { origin: url.origin, path: pathname, href: url.origin + pathname };
}

const PORT = readPositiveIntEnv('PORT', DEFAULT_PORT);
if (PORT > 65535) failStartup('PORT must be between 1 and 65535');

const UPSTREAM = parseUpstream((process.env.UPSTREAM ?? '').trim() || DEFAULT_UPSTREAM);
const SESSION_ID = readHeaderEnv('GO_SESSION_ID', DEFAULT_SESSION_ID);
const PROXY_USER_AGENT = readHeaderEnv('PROXY_USER_AGENT', DEFAULT_USER_AGENT);
const MAX_BODY_BYTES = readPositiveIntEnv('MAX_BODY_BYTES', DEFAULT_MAX_BODY_BYTES);
const UPSTREAM_TIMEOUT_MS = readPositiveIntEnv('UPSTREAM_TIMEOUT_MS', DEFAULT_UPSTREAM_TIMEOUT_MS);

if (typeof fetch !== 'function' || typeof Readable.fromWeb !== 'function') {
  failStartup('Node.js >= 22 with built-in fetch is required');
}

function describeError(err) {
  if (!err) return 'unknown error';
  const cause = err.cause;
  if (cause && typeof cause === 'object') {
    const detail = cause.code || cause.name;
    if (detail) return String(detail);
  }
  return String(err.code || err.name || 'error');
}

function connectionTokens(value) {
  const tokens = new Set();
  if (!value) return tokens;
  for (const part of String(value).split(',')) {
    const token = part.trim().toLowerCase();
    if (token) tokens.add(token);
  }
  return tokens;
}

/**
 * Validates the request target and classifies it. Only origin-form paths under
 * /v1 (plus GET/HEAD /health) are accepted; traversal segments (raw or
 * percent-encoded), duplicate slashes, control characters and fragments are
 * rejected before anything is forwarded.
 */
function resolveRoute(rawUrl) {
  const badPath = { error: 400, message: 'Malformed request path.', code: 'invalid_path' };

  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > MAX_URL_LENGTH) {
    return badPath;
  }
  if (rawUrl[0] !== '/' || rawUrl.startsWith('//') || rawUrl.includes('#')) return badPath;
  if (/[\\\s\x00-\x1f\x7f]/.test(rawUrl)) return badPath;

  const queryIndex = rawUrl.indexOf('?');
  const pathname = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
  const search = queryIndex === -1 ? '' : rawUrl.slice(queryIndex);

  if (pathname === '/health') return { kind: 'health' };
  if (pathname !== '/v1' && !pathname.startsWith('/v1/')) {
    return { error: 404, message: 'Not found. Use a /v1/... endpoint or GET /health.', code: 'not_found' };
  }

  const subpath = pathname.slice(3); // '' | '/' | '/models' | '/chat/completions' | '/...'
  if (subpath.includes('//')) return badPath;

  for (const segment of subpath.split('/')) {
    if (segment === '') continue;
    let decoded;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return badPath;
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      /[\x00-\x1f\x7f]/.test(decoded)
    ) {
      return badPath;
    }
  }

  const normalized = subpath.replace(/\/+$/, '');
  let kind = 'forward';
  if (normalized === '/chat/completions') kind = 'chat';
  else if (normalized === '/models') kind = 'models';

  return { kind, subpath, search };
}

function buildUpstreamHeaders(req) {
  const headers = new Headers();
  const linked = connectionTokens(req.headers.connection);

  for (const [rawKey, rawValue] of Object.entries(req.headers)) {
    if (rawValue === undefined) continue;
    const key = rawKey.toLowerCase();
    if (STRIP_REQUEST_HEADERS.has(key) || linked.has(key)) continue;
    const value = Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue);
    headers.append(key, value);
  }

  // The caller's key is forwarded verbatim; never log or persist it here.
  if (req.headers.authorization) {
    headers.set('authorization', req.headers.authorization);
  }

  // Ask for an identity response so content-length/encoding stay meaningful,
  // then apply the headers that identify this proxy honestly.
  headers.set('accept-encoding', 'identity');
  headers.set('user-agent', PROXY_USER_AGENT);
  headers.set('x-opencode-session', SESSION_ID);
  return headers;
}

function buildResponseHeaders(upstreamHeaders) {
  const headers = {};
  const linked = connectionTokens(upstreamHeaders.get('connection'));
  const cookies = typeof upstreamHeaders.getSetCookie === 'function' ? upstreamHeaders.getSetCookie() : [];

  upstreamHeaders.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIP_RESPONSE_HEADERS.has(lower) || linked.has(lower) || lower === 'set-cookie') return;
    headers[lower] = value;
  });

  if (cookies.length > 0) headers['set-cookie'] = cookies;
  return headers;
}

function sendJson(res, status, payload, extraHeaders) {
  if (res.headersSent) {
    if (!res.destroyed) res.destroy();
    return;
  }
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    ...(extraHeaders || {}),
  });
  res.end(body);
}

function sendError(res, status, message, type, code, extraHeaders) {
  sendJson(res, status, { error: { message, type, code } }, extraHeaders);
}

function sendMethodNotAllowed(res, allow) {
  sendError(res, 405, 'Method not allowed for this endpoint.', 'invalid_request_error', 'method_not_allowed', {
    allow,
  });
}

function sendPayloadTooLarge(req, res) {
  // Stop consuming the oversized upload; Connection: close makes the server
  // drop the socket once the 413 response has been flushed.
  req.pause();
  sendError(
    res,
    413,
    `Request body exceeds the ${MAX_BODY_BYTES}-byte limit.`,
    'invalid_request_error',
    'request_too_large',
    { connection: 'close' }
  );
}

/**
 * Reads the request body into a Buffer, enforcing MAX_BODY_BYTES while
 * streaming. Uses explicit listeners instead of `for await` so an oversized
 * request is paused rather than destroyed before the 413 can be written.
 */
function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      if (err) reject(err);
      else resolve(value);
    };

    const onData = (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.pause();
        const err = new Error('Request body too large');
        err.code = 'BODY_TOO_LARGE';
        finish(err);
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => finish(null, Buffer.concat(chunks, total));
    const onError = () => {
      const err = new Error('Client aborted request');
      err.code = 'CLIENT_ABORT';
      finish(err);
    };
    const onAborted = onError;

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

function sendHealth(req, res) {
  const body = JSON.stringify({ ok: true, upstream: UPSTREAM.href });
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

async function handleRequest(req, res) {
  // Never let a dropped client surface as an unhandled stream error.
  req.on('error', () => {});
  res.on('error', () => {});

  const route = resolveRoute(req.url);
  if (route.error) {
    sendError(res, route.error, route.message, 'invalid_request_error', route.code);
    return;
  }

  const method = (req.method || 'GET').toUpperCase();

  if (route.kind === 'health') {
    if (method !== 'GET' && method !== 'HEAD') {
      sendMethodNotAllowed(res, 'GET, HEAD');
      return;
    }
    sendHealth(req, res);
    return;
  }

  if (route.kind === 'chat' && method !== 'POST') {
    sendMethodNotAllowed(res, 'POST');
    return;
  }
  if (route.kind === 'models' && method !== 'GET' && method !== 'HEAD') {
    sendMethodNotAllowed(res, 'GET, HEAD');
    return;
  }
  if (route.kind === 'forward' && !FORWARD_METHODS.has(method)) {
    sendMethodNotAllowed(res, [...FORWARD_METHODS].join(', '));
    return;
  }

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const contentLength = req.headers['content-length'];
  if (hasBody && contentLength !== undefined) {
    if (!/^\d+$/.test(contentLength)) {
      sendError(res, 400, 'Invalid Content-Length header.', 'invalid_request_error', 'invalid_content_length');
      return;
    }
    if (Number(contentLength) > MAX_BODY_BYTES) {
      sendPayloadTooLarge(req, res);
      return;
    }
  }

  // --- client abort + timeout bookkeeping ---------------------------------
  let clientGone = false;
  let timedOut = false;
  const controller = new AbortController();
  let timer = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const armTimer = (fn) => {
    clearTimer();
    timer = setTimeout(fn, UPSTREAM_TIMEOUT_MS);
  };

  res.on('close', () => {
    if (!res.writableEnded) {
      clientGone = true;
      clearTimer();
      controller.abort();
    }
  });

  // --- request body --------------------------------------------------------
  let body;
  if (hasBody) {
    try {
      body = await readBody(req, MAX_BODY_BYTES);
    } catch (err) {
      clearTimer();
      if (clientGone || res.destroyed || err.code === 'CLIENT_ABORT') return;
      if (err.code === 'BODY_TOO_LARGE') {
        sendPayloadTooLarge(req, res);
        return;
      }
      sendError(res, 400, 'Could not read request body.', 'invalid_request_error', 'invalid_body');
      return;
    }
  }
  if (clientGone || res.destroyed) return;

  // --- forward -------------------------------------------------------------
  let headers;
  try {
    headers = buildUpstreamHeaders(req);
  } catch {
    sendError(res, 400, 'Invalid request headers.', 'invalid_request_error', 'invalid_headers');
    return;
  }

  // /v1 -> UPSTREAM root, /v1/chat/completions -> UPSTREAM/chat/completions
  const suffix = route.subpath === '' || route.subpath === '/' ? '/' : route.subpath;
  const target = UPSTREAM.origin + UPSTREAM.path + suffix + route.search;

  const init = { method, headers, redirect: 'manual', signal: controller.signal };
  if (hasBody) init.body = body;

  armTimer(() => {
    timedOut = true;
    controller.abort();
  });

  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch (err) {
    clearTimer();
    if (clientGone || res.destroyed) return;
    if (timedOut) {
      console.error(`[go-proxy] upstream timeout after ${UPSTREAM_TIMEOUT_MS} ms`);
      sendError(res, 504, `Upstream did not respond within ${UPSTREAM_TIMEOUT_MS} ms.`, 'proxy_timeout', 'upstream_timeout');
      return;
    }
    console.error(`[go-proxy] upstream request failed (${describeError(err)})`);
    sendError(res, 502, 'Upstream request failed.', 'proxy_error', 'upstream_unreachable');
    return;
  }
  clearTimer();

  if (clientGone || res.destroyed) {
    if (upstream.body) upstream.body.cancel().catch(() => {});
    return;
  }

  // --- relay response ------------------------------------------------------
  const responseHeaders = buildResponseHeaders(upstream.headers);
  const bodyless = !upstream.body || method === 'HEAD' || upstream.status === 204 || upstream.status === 304;

  res.writeHead(upstream.status, responseHeaders);

  if (bodyless) {
    if (upstream.body) upstream.body.cancel().catch(() => {});
    res.end();
    return;
  }

  // Send headers right away so streamed (SSE) responses reach the client
  // without waiting for the first token.
  res.flushHeaders();

  // Idle timeout for the response body: abort if upstream stalls for
  // UPSTREAM_TIMEOUT_MS without delivering a chunk.
  let streamTimedOut = false;
  const onIdleTimeout = () => {
    clearTimer();
    streamTimedOut = true;
    controller.abort();
    if (!res.destroyed) res.destroy();
  };
  armTimer(onIdleTimeout);

  const nodeBody = Readable.fromWeb(upstream.body);
  // pipeline() attaches its own 'data' listener synchronously in this tick,
  // so resetting the idle timer here does not steal chunks.
  nodeBody.on('data', () => {
    if (!streamTimedOut) armTimer(onIdleTimeout);
  });

  try {
    await pipeline(nodeBody, res);
  } catch (err) {
    if (!clientGone && !streamTimedOut) {
      console.error(`[go-proxy] upstream stream failed (${describeError(err)})`);
    }
    if (!res.destroyed) res.destroy();
  } finally {
    clearTimer();
    if (streamTimedOut) {
      console.error(`[go-proxy] upstream stream timed out after ${UPSTREAM_TIMEOUT_MS} ms of inactivity`);
    }
  }
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error(`[go-proxy] unexpected error (${describeError(err)})`);
    try {
      if (!res.headersSent) {
        sendError(res, 500, 'Internal proxy error.', 'proxy_error', 'internal_error');
      } else if (!res.destroyed) {
        res.destroy();
      }
    } catch {
      if (!res.destroyed) res.destroy();
    }
  });
});

server.on('clientError', (err, socket) => {
  if (socket.writable) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  } else {
    socket.destroy();
  }
});

server.on('error', (err) => {
  console.error(`[go-proxy] server error (${describeError(err)})`);
  process.exit(1);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[go-proxy] received ${signal}, shutting down`);
  server.close(() => process.exit(0));
  if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[go-proxy] listening on 0.0.0.0:${PORT} -> ${UPSTREAM.href}`);
});
