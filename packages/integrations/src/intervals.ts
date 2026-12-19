import { normalizeWeatherForecast } from './weather';
import type { IcuWeatherForecast } from './weather';

export type { IcuWeatherForecast } from './weather';

/** Default Intervals.icu REST API base URL. */
export const INTERVALS_DEFAULT_BASE_URL = 'https://intervals.icu/api/v1';
/** Default request timeout in milliseconds. */
export const INTERVALS_DEFAULT_TIMEOUT_MS = 20_000;

export interface IntervalsClientConfig {
  /** Personal Intervals.icu API key (HTTP Basic password; username is always `API_KEY`). */
  apiKey: string;
  /** Athlete ID path segment; defaults to `0` (the key owner). */
  athleteId?: string;
  /** Base URL; defaults to `https://intervals.icu/api/v1`. */
  baseUrl?: string;
  /** Optional fetch implementation (defaults to global `fetch`). */
  fetchImpl?: typeof fetch;
  /** Optional User-Agent header. */
  userAgent?: string;
  /** Per-request timeout in milliseconds (default 20s). */
  timeoutMs?: number;
}

export interface IcuAthlete {
  id: string;
  name?: string;
  firstname?: string;
  timezone?: string;
  weight?: number;
  icu_weight?: number;
  icu_resting_hr?: number;
  sex?: string;
  city?: string;
  state?: string;
  country?: string;
  measurement_preference?: string;
  fahrenheit?: boolean;
  locale?: string;
  icu_date_of_birth?: string;
  /** Active sport / filter fields that some Intervals.icu payloads embed; kept only when present. */
  active_sport?: string;
  activeSport?: string;
  sports?: unknown;
  sport_filters?: unknown;
  sportFilters?: unknown;
  activity_filters?: unknown;
  activityFilters?: unknown;
  filters?: unknown;
  sportSettings?: IcuSportSetting[];
}

export interface IcuSportSetting {
  id?: number;
  types?: string[];
  ftp?: number | null;
  indoor_ftp?: number | null;
  lthr?: number | null;
  max_hr?: number | null;
  threshold_pace?: number | null;
  pace_units?: string | null;
  power_zones?: number[];
  hr_zones?: number[];
  pace_zones?: number[];
  power_zone_names?: string[];
  hr_zone_names?: string[];
  pace_zone_names?: string[];
  sweet_spot_min?: number | null;
  sweet_spot_max?: number | null;
  w_prime?: number | null;
  updated?: string;
}

export interface IcuActivity {
  id: string;
  start_date_local?: string;
  type?: string;
  name?: string;
  description?: string;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  icu_training_load?: number | null;
  icu_intensity?: number | null;
  icu_average_watts?: number | null;
  icu_weighted_avg_watts?: number | null;
  average_heartrate?: number | null;
  max_heartrate?: number | null;
  average_speed?: number | null;
  icu_rpe?: number | null;
  feel?: number | null;
  perceived_exertion?: number | null;
  paired_event_id?: number | null;
  source?: string | null;
  trainer?: boolean;
  race?: boolean;
  threshold_pace?: number | null;
  icu_zone_times?: unknown[];
  icu_hr_zone_times?: number[];
  icu_resting_hr?: number | null;
  average_weather_temp?: number | null;
  average_feels_like?: number | null;
  average_wind_speed?: number | null;
  average_wind_gust?: number | null;
  max_rain?: number | null;
  device_name?: string | null;
  [key: string]: unknown;
}

export interface IcuWellness {
  id: string;
  ctl?: number | null;
  atl?: number | null;
  rampRate?: number | null;
  ctlLoad?: number | null;
  atlLoad?: number | null;
  restingHR?: number | null;
  hrv?: number | null;
  hrvSDNN?: number | null;
  readiness?: number | null;
  sleepSecs?: number | null;
  sleepScore?: number | null;
  sleepQuality?: number | null;
  avgSleepingHR?: number | null;
  soreness?: number | null;
  fatigue?: number | null;
  stress?: number | null;
  mood?: number | null;
  motivation?: number | null;
  injury?: number | null;
  spO2?: number | null;
  systolic?: number | null;
  diastolic?: number | null;
  hydration?: number | null;
  hydrationVolume?: number | null;
  bloodGlucose?: number | null;
  lactate?: number | null;
  bodyFat?: number | null;
  vo2max?: number | null;
  kcalConsumed?: number | null;
  steps?: number | null;
  respiration?: number | null;
  comments?: string | null;
  weight?: number | null;
  tempWeight?: boolean | null;
  tempRestingHR?: boolean | null;
  locked?: boolean | null;
  sportInfo?: Array<{
    type?: string;
    eftp?: number | null;
    wPrime?: number | null;
    pMax?: number | null;
  }>;
  updated?: string | null;
}

export interface IcuEvent {
  id?: number;
  uid?: string;
  athlete_id?: string;
  start_date_local?: string;
  end_date_local?: string;
  category?: string;
  type?: string;
  name?: string;
  description?: string;
  moving_time?: number | null;
  target?: string | null;
  external_id?: string | null;
  indoor?: boolean;
  icu_training_load?: number | null;
  icu_intensity?: number | null;
  icu_ftp?: number | null;
  workout_doc?: unknown;
  updated?: string | null;
  oauth_client_id?: number | null;
  created_by_id?: string | null;
  color?: string | null;
  tags?: string[];
  push_errors?: unknown[];
  [key: string]: unknown;
}

export interface IcuEventPayload {
  category: 'WORKOUT' | 'NOTE' | string;
  start_date_local: string;
  type?: string;
  name: string;
  description?: string;
  moving_time?: number;
  target?: 'POWER' | 'HR' | 'PACE' | 'AUTO' | string;
  external_id?: string;
  indoor?: boolean;
  tags?: string[];
  color?: string;
  [key: string]: unknown;
}

export interface IcuForecastLocation {
  id?: number;
  provider?: string;
  location?: string;
  label?: string;
  lat?: number;
  lon?: number;
  enabled?: boolean;
}

export interface IcuWeatherConfig {
  forecasts?: IcuForecastLocation[];
}

export interface IcuActivityWeatherSummary {
  start_index?: number;
  end_index?: number;
  start_secs?: number;
  end_secs?: number;
  moving_time?: number;
  whole_activity?: boolean;
  average_temp?: number;
  min_temp?: number;
  max_temp?: number;
  average_weather_temp?: number;
  min_weather_temp?: number;
  max_weather_temp?: number;
  average_feels_like?: number;
  min_feels_like?: number;
  max_feels_like?: number;
  average_wind_speed?: number;
  min_wind_speed?: number;
  max_wind_speed?: number;
  average_wind_gust?: number;
  min_wind_gust?: number;
  max_wind_gust?: number;
  prevailing_wind_deg?: number;
  average_yaw?: number;
  headwind_percent?: number;
  tailwind_percent?: number;
  max_rain?: number;
  max_showers?: number;
  max_snow?: number;
  average_clouds?: number;
  description?: string;
  [key: string]: unknown;
}

/** Error thrown for every failed Intervals.icu request (HTTP errors and transport failures). */
export class IntervalsApiError extends Error {
  /** HTTP status code, or `0` for network / timeout failures. */
  status: number;
  /** Parsed numeric `Retry-After` header in seconds, when present. */
  retryAfterSeconds?: number;
  /** Short, redacted snippet of the response body (always < 300 characters). */
  bodySnippet?: string;

  constructor(message: string, status = 0, options: { retryAfterSeconds?: number; bodySnippet?: string; cause?: unknown } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'IntervalsApiError';
    this.status = status;
    if (options.retryAfterSeconds !== undefined) this.retryAfterSeconds = options.retryAfterSeconds;
    if (options.bodySnippet !== undefined) this.bodySnippet = options.bodySnippet;
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

type UnknownRecord = Record<string, unknown>;
type Expectation = 'object' | 'array' | 'array-or-null' | 'any';

interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  expect?: Expectation;
  allowEmpty?: boolean;
}

const DEFAULT_USER_AGENT = 'intervallwerk/0.1 (self-hosted; @intervallwerk/integrations)';
const MAX_SNIPPET_LENGTH = 280;

interface BufferLike {
  from(data: string, encoding: string): { toString(encoding: string): string };
}

/** Base64 encoder that works in Node (Buffer) and browsers (btoa), UTF-8 safe. */
function base64Encode(input: string): string {
  const maybeBuffer = (globalThis as { Buffer?: BufferLike }).Buffer;
  if (maybeBuffer && typeof maybeBuffer.from === 'function') {
    return maybeBuffer.from(input, 'utf8').toString('base64');
  }
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  throw new Error('No base64 encoder is available in this environment');
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Removes known secrets and secret-looking key/value pairs from a string. */
function redactSecrets(text: string, secrets: ReadonlyArray<string | undefined>): string {
  let out = text;
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 3) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  out = out.replace(
    /("?(?:icu_api_key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|password|secret|authorization)"?\s*[:=]\s*"?)([^"\s,}&]+)/gi,
    '$1[REDACTED]',
  );
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]');
  return out;
}

/** Flattens whitespace, redacts secrets, and truncates to fewer than 300 characters. */
function makeSnippet(text: string, secret: string | undefined, maxLength = MAX_SNIPPET_LENGTH): string {
  const redacted = redactSecrets(text, [secret]).replace(/\s+/g, ' ').trim();
  if (redacted.length <= maxLength) return redacted;
  return `${redacted.slice(0, maxLength - 1)}…`;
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

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'string') return 'a string';
  if (typeof value === 'number') return 'a number';
  if (typeof value === 'boolean') return 'a boolean';
  return 'an object';
}

function parseRetryAfter(headers: Headers | undefined): number | undefined {
  try {
    const raw = headers?.get?.('retry-after');
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return undefined;
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? seconds : undefined;
  } catch {
    return undefined;
  }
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

// ---------------------------------------------------------------------------
// Athlete sanitization: whitelist only. Never return or persist the raw athlete.
// ---------------------------------------------------------------------------

const SECRET_KEY_RE = /(api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|password|authorization|e-?mail)/i;

function sanitizeSportSetting(raw: unknown): IcuSportSetting | undefined {
  if (!isRecord(raw)) return undefined;
  const out: UnknownRecord = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SECRET_KEY_RE.test(key)) continue;
    if (value === undefined) continue;
    out[key] = value;
  }
  return out as IcuSportSetting;
}

function sanitizeAthlete(raw: UnknownRecord, fallbackId: string): IcuAthlete {
  const rawId = raw.id;
  const id =
    typeof rawId === 'string' && rawId.trim() !== ''
      ? rawId
      : typeof rawId === 'number' && Number.isFinite(rawId)
        ? String(rawId)
        : fallbackId;

  // Explicit whitelist — do NOT spread `raw` and do NOT copy icu_api_key or private fields.
  const athlete: IcuAthlete = { id };
  if (typeof raw.name === 'string') athlete.name = raw.name;
  if (typeof raw.firstname === 'string') athlete.firstname = raw.firstname;
  if (typeof raw.timezone === 'string') athlete.timezone = raw.timezone;
  if (typeof raw.weight === 'number' && Number.isFinite(raw.weight)) athlete.weight = raw.weight;
  if (typeof raw.icu_weight === 'number' && Number.isFinite(raw.icu_weight)) athlete.icu_weight = raw.icu_weight;
  if (typeof raw.icu_resting_hr === 'number' && Number.isFinite(raw.icu_resting_hr)) athlete.icu_resting_hr = raw.icu_resting_hr;
  if (typeof raw.sex === 'string') athlete.sex = raw.sex;
  if (typeof raw.city === 'string') athlete.city = raw.city;
  if (typeof raw.state === 'string') athlete.state = raw.state;
  if (typeof raw.country === 'string') athlete.country = raw.country;
  if (typeof raw.measurement_preference === 'string') athlete.measurement_preference = raw.measurement_preference;
  if (typeof raw.fahrenheit === 'boolean') athlete.fahrenheit = raw.fahrenheit;
  if (typeof raw.locale === 'string') athlete.locale = raw.locale;
  if (typeof raw.icu_date_of_birth === 'string') athlete.icu_date_of_birth = raw.icu_date_of_birth;

  // Optional active sport / filter fields, kept only when present.
  if (typeof raw.active_sport === 'string') athlete.active_sport = raw.active_sport;
  if (typeof raw.activeSport === 'string') athlete.activeSport = raw.activeSport;
  if (raw.sports !== undefined && raw.sports !== null) athlete.sports = raw.sports;
  if (raw.sport_filters !== undefined && raw.sport_filters !== null) athlete.sport_filters = raw.sport_filters;
  if (raw.sportFilters !== undefined && raw.sportFilters !== null) athlete.sportFilters = raw.sportFilters;
  if (raw.activity_filters !== undefined && raw.activity_filters !== null) athlete.activity_filters = raw.activity_filters;
  if (raw.activityFilters !== undefined && raw.activityFilters !== null) athlete.activityFilters = raw.activityFilters;
  if (raw.filters !== undefined && raw.filters !== null) athlete.filters = raw.filters;

  if (Array.isArray(raw.sportSettings)) {
    const settings: IcuSportSetting[] = [];
    for (const entry of raw.sportSettings) {
      const sanitized = sanitizeSportSetting(entry);
      if (sanitized) settings.push(sanitized);
    }
    athlete.sportSettings = settings;
  }

  return athlete;
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class IntervalsClient {
  private readonly apiKey: string;
  private readonly athleteId: string;
  private readonly baseUrl: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly userAgent: string;
  private readonly timeoutMs: number;

  constructor(config: IntervalsClientConfig) {
    this.apiKey = typeof config.apiKey === 'string' ? config.apiKey : '';
    const athleteId = typeof config.athleteId === 'string' ? config.athleteId.trim() : '';
    this.athleteId = athleteId === '' ? '0' : athleteId;
    const rawBaseUrl =
      typeof config.baseUrl === 'string' && config.baseUrl.trim() !== '' ? config.baseUrl.trim() : INTERVALS_DEFAULT_BASE_URL;
    this.baseUrl = rawBaseUrl.replace(/\/+$/, '');
    this.fetchImpl = config.fetchImpl;
    this.userAgent =
      typeof config.userAgent === 'string' && config.userAgent.trim() !== '' ? config.userAgent.trim() : DEFAULT_USER_AGENT;
    this.timeoutMs =
      typeof config.timeoutMs === 'number' && Number.isFinite(config.timeoutMs) && config.timeoutMs > 0
        ? config.timeoutMs
        : INTERVALS_DEFAULT_TIMEOUT_MS;
  }

  private get athletePath(): string {
    return `/athlete/${encodeURIComponent(this.athleteId)}`;
  }

  /** Fetches the athlete and returns only whitelisted, non-secret fields (never the raw payload). */
  async getAthlete(): Promise<IcuAthlete> {
    const payload = await this.requestJson('GET', this.athletePath, { expect: 'object' });
    return sanitizeAthlete(payload as UnknownRecord, this.athleteId);
  }

  async getSportSettings(): Promise<IcuSportSetting[]> {
    const payload = await this.requestJson('GET', `${this.athletePath}/sport-settings`, { expect: 'array' });
    return payload as IcuSportSetting[];
  }

  async listActivities(oldest: string, newest: string): Promise<IcuActivity[]> {
    const payload = await this.requestJson('GET', `${this.athletePath}/activities`, {
      query: { oldest, newest },
      expect: 'array-or-null',
    });
    return payload as IcuActivity[];
  }

  async listWellness(oldest: string, newest: string): Promise<IcuWellness[]> {
    const payload = await this.requestJson('GET', `${this.athletePath}/wellness`, {
      query: { oldest, newest },
      expect: 'array-or-null',
    });
    return payload as IcuWellness[];
  }

  async listEvents(oldest: string, newest: string): Promise<IcuEvent[]> {
    const payload = await this.requestJson('GET', `${this.athletePath}/events`, {
      query: { oldest, newest },
      expect: 'array-or-null',
    });
    return payload as IcuEvent[];
  }

  async createEvents(events: IcuEventPayload[], opts?: { upsert?: boolean }): Promise<IcuEvent[]> {
    const payload = await this.requestJson('POST', `${this.athletePath}/events/bulk`, {
      query: { upsert: opts?.upsert === true ? 'true' : 'false' },
      body: events,
      expect: 'array-or-null',
    });
    return payload as IcuEvent[];
  }

  async getEvent(eventId: number | string): Promise<IcuEvent> {
    const payload = await this.requestJson('GET', `${this.athletePath}/events/${encodeURIComponent(String(eventId))}`, {
      expect: 'object',
    });
    return payload as IcuEvent;
  }

  /** Update a single event owned by this app (PUT /athlete/{id}/events/{eventId}). */
  async updateEvent(eventId: number | string, event: Partial<IcuEventPayload>): Promise<IcuEvent> {
    const payload = await this.requestJson('PUT', `${this.athletePath}/events/${encodeURIComponent(String(eventId))}`, {
      body: event,
      expect: 'object',
    });
    return payload as IcuEvent;
  }

  async deleteEvents(refs: Array<{ id?: number; external_id?: string }>): Promise<unknown> {
    return this.requestJson('PUT', `${this.athletePath}/events/bulk-delete`, {
      body: refs,
      expect: 'any',
      allowEmpty: true,
    });
  }

  async getWeatherConfig(): Promise<IcuWeatherConfig> {
    const payload = await this.requestJson('GET', `${this.athletePath}/weather-config`, { expect: 'object' });
    return payload as IcuWeatherConfig;
  }

  /**
   * Fetches and normalizes the weather forecast. When `raw` is supplied, no HTTP request is
   * made and the given payload is normalized directly (useful for replaying captured fixtures).
   */
  async getWeatherForecast(raw?: unknown): Promise<IcuWeatherForecast> {
    if (raw !== undefined) {
      const { locations, warnings } = normalizeWeatherForecast(raw);
      return { raw, locations, warnings };
    }
    const payload = await this.requestJson('GET', `${this.athletePath}/weather-forecast`, { expect: 'any' });
    const { locations, warnings } = normalizeWeatherForecast(payload);
    return { raw: payload, locations, warnings };
  }

  async getActivityWeatherSummary(activityId: string): Promise<IcuActivityWeatherSummary> {
    const payload = await this.requestJson('GET', `/activity/${encodeURIComponent(String(activityId))}/weather-summary`, {
      expect: 'object',
    });
    return payload as IcuActivityWeatherSummary;
  }

  /** Calls `GET /athlete/{id}` and never throws; maps common failures to stable messages. */
  async testConnection(): Promise<{ ok: true; athlete: IcuAthlete } | { ok: false; error: string; status?: number }> {
    try {
      const athlete = await this.getAthlete();
      return { ok: true, athlete };
    } catch (err) {
      if (err instanceof IntervalsApiError) {
        if (err.status === 401) return { ok: false, error: 'Invalid Intervals.icu API key', status: 401 };
        if (err.status === 403) return { ok: false, error: 'Intervals.icu denied access. Check the API key permissions.', status: 403 };
        if (err.status === 429) {
          return { ok: false, error: 'Intervals.icu rate limit exceeded. Please wait and try again.', status: 429 };
        }
        if (err.status === 0) return { ok: false, error: `Network error: ${err.message}`, status: 0 };
        return { ok: false, error: err.message, status: err.status };
      }
      return { ok: false, error: 'Unexpected error while connecting to Intervals.icu' };
    }
  }

  // -------------------------------------------------------------------------
  // Request plumbing
  // -------------------------------------------------------------------------

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    let url = `${this.baseUrl}${path}`;
    if (query) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) params.set(key, String(value));
      }
      const qs = params.toString();
      if (qs !== '') url += `?${qs}`;
    }
    return url;
  }

  private async requestJson(method: string, path: string, opts: RequestOptions = {}): Promise<unknown> {
    const url = this.buildUrl(path, opts.query);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Basic ${base64Encode(`API_KEY:${this.apiKey}`)}`,
    };
    if (this.userAgent !== '') headers['User-Agent'] = this.userAgent;

    const init: RequestInit = { method, headers, signal: createTimeoutSignal(this.timeoutMs) };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }

    const fetchFn = this.fetchImpl ?? fetch;
    let response: Response;
    try {
      response = await fetchFn(url, init);
    } catch (err) {
      throw this.toTransportError(err);
    }

    if (!response.ok) {
      throw await this.toHttpError(response, method, path);
    }

    const expect = opts.expect ?? 'any';
    const status = response.status;
    const payload = await this.readPayload(response, method, path);
    if (payload === undefined) {
      if (opts.allowEmpty === true) return null;
      throw new IntervalsApiError(`Intervals.icu returned an empty response for ${method} ${path} (HTTP ${status})`, status);
    }
    return this.validateShape(payload, expect, method, path, status);
  }

  /** Reads response text, falling back to `json()` for minimal Response-like mocks. */
  private async readRawText(response: Response, onAbort: (err: unknown) => IntervalsApiError): Promise<string> {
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

  private async toHttpError(response: Response, method: string, path: string): Promise<IntervalsApiError> {
    const status = response.status;
    let rawText = '';
    try {
      rawText = await this.readRawText(response, (err) => this.toTransportError(err));
    } catch (err) {
      if (err instanceof IntervalsApiError) throw err;
      rawText = '';
    }
    const snippet = makeSnippet(rawText, this.apiKey);
    const retryAfterSeconds = parseRetryAfter(response.headers);
    const statusText =
      typeof response.statusText === 'string' && response.statusText.trim() !== '' ? ` ${response.statusText.trim()}` : '';
    const message = `Intervals.icu ${method} ${path} failed with HTTP ${status}${statusText}${snippet !== '' ? `: ${snippet}` : ''}`;
    return new IntervalsApiError(message, status, {
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      ...(snippet !== '' ? { bodySnippet: snippet } : {}),
    });
  }

  private async readPayload(response: Response, method: string, path: string): Promise<unknown> {
    const status = response.status;
    const text = await this.readRawText(response, (err) => this.toTransportError(err));
    if (text.trim() === '') return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      // Minimal test doubles may only implement json(); give them a chance before failing.
      if (typeof response.json === 'function') {
        try {
          const data: unknown = await response.json();
          if (data !== undefined) return data;
        } catch (err) {
          if (isAbortLike(err)) throw this.toTransportError(err);
        }
      }
      const snippet = makeSnippet(text, this.apiKey);
      throw new IntervalsApiError(
        `Intervals.icu returned a non-JSON response for ${method} ${path} (HTTP ${status}): ${snippet}`,
        status,
        { bodySnippet: snippet },
      );
    }
  }

  private validateShape(payload: unknown, expect: Expectation, method: string, path: string, status: number): unknown {
    if (expect === 'any') return payload;
    if (expect === 'array-or-null') {
      if (payload === null) return [];
      if (!Array.isArray(payload)) throw this.shapeError(method, path, status, 'an array', payload);
      return payload;
    }
    if (expect === 'array') {
      if (!Array.isArray(payload)) throw this.shapeError(method, path, status, 'an array', payload);
      return payload;
    }
    if (!isRecord(payload)) throw this.shapeError(method, path, status, 'an object', payload);
    return payload;
  }

  private shapeError(method: string, path: string, status: number, expected: string, payload: unknown): IntervalsApiError {
    return new IntervalsApiError(
      `Unexpected response from Intervals.icu for ${method} ${path}: expected ${expected} but received ${describeType(payload)}`,
      status,
    );
  }

  private toTransportError(err: unknown): IntervalsApiError {
    if (isAbortLike(err)) {
      return new IntervalsApiError(`Intervals.icu request timed out after ${this.timeoutMs}ms`, 0, { cause: err });
    }
    const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown network error';
    const detail = makeSnippet(rawMessage, this.apiKey, 200);
    const message = detail !== '' ? `Intervals.icu network request failed: ${detail}` : 'Intervals.icu network request failed';
    return new IntervalsApiError(message, 0, { cause: err });
  }
}


