/**
 * Weather forecast normalizer for Intervals.icu.
 *
 * The live Intervals.icu `/weather-forecast` response is not fully described by the
 * OpenAPI schema: it forwards provider (OpenWeather) style `daily` and 3-hourly
 * `hourly` / `three_hourly` / `list` buckets per forecast location. This module treats
 * the payload as untrusted JSON: it never throws on a single bad item, records
 * warnings for anything it could not parse, and leaves unknown values undefined
 * (it never guesses weather values).
 *
 * Units: normalized slots always use metric units — °C, km/h, mm, %.
 * Wind assumption: OpenWeather-style `wind_speed`, `wind_gust`, `wind.speed` and
 * `wind.gust` values are treated as metres per second and converted to km/h (×3.6).
 * If a payload already carries `wind_kmh` / `windKmh` (or `gustKmh` / `wind_gust_kmh`),
 * those values are used directly and never converted. If an upstream integration
 * ever supplies OpenWeather-style fields in another unit, convert them before
 * calling this normalizer.
 *
 * Timezone caveat: `dt_txt` and explicit `date` / `time` fields are kept exactly as
 * the provider wrote them (normally local time at the forecast location). Unix `dt`
 * values are converted to UTC date/time (ISO 8601) because no location timezone is
 * available here.
 */

export interface NormalizedWeatherSlot {
  /** Calendar date, `YYYY-MM-DD` (as written by the provider; not timezone-converted). */
  date: string;
  /** 24h `HH:mm`; omitted for daily slots unless the source was already normalized. */
  time?: string;
  tempC?: number;
  feelsLikeC?: number;
  humidityPct?: number;
  windKmh?: number;
  gustKmh?: number;
  rainMm?: number;
  snowMm?: number;
  precipProbabilityPct?: number;
  snow?: boolean;
  storm?: boolean;
  condition?: string;
  precision: 'hourly' | 'daily';
}

export interface NormalizedForecastLocation {
  id?: number;
  provider?: string;
  label?: string;
  location?: string;
  lat?: number;
  lon?: number;
  enabled?: boolean;
  error?: string | null;
  slots: NormalizedWeatherSlot[];
}

/** Normalized result returned by `IntervalsClient.getWeatherForecast()`. */
export interface IcuWeatherForecast {
  /** The unmodified JSON payload returned by Intervals.icu (or passed in for normalization). */
  raw: unknown;
  locations: NormalizedForecastLocation[];
  warnings: string[];
}

export interface NormalizedWeatherForecast {
  locations: NormalizedForecastLocation[];
  warnings: string[];
}

type UnknownRecord = Record<string, unknown>;
type SlotPrecision = 'hourly' | 'daily';

const HOURLY_BUCKET_KEYS = ['hourly', 'three_hourly', 'threeHourly', 'slots', 'list'] as const;
const DAILY_TEMP_KEYS = ['day', 'max', 'mid', 'min', 'morn', 'eve', 'night'] as const;
const MS_TO_KMH = 3.6;
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?/;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const parsed = toFiniteNumber(value);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

function cleanString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/** Normalizes `H:mm`, `HH:mm` or `HH:mm:ss` to `HH:mm`; returns undefined when invalid. */
function normalizeTimeValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

/**
 * Parses a date / datetime string. Keeps the wall-clock date and time as written
 * (no timezone conversion). Returns undefined when the string is not a valid date.
 */
function parseDateLike(value: string): { date: string; time?: string } | undefined {
  const match = DATE_TIME_RE.exec(value.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidDate(year, month, day)) return undefined;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  if (match[4] !== undefined && match[5] !== undefined) {
    const hours = Number(match[4]);
    const minutes = Number(match[5]);
    if (hours <= 23 && minutes <= 59) {
      return { date, time: `${String(hours).padStart(2, '0')}:${match[5]}` };
    }
  }
  return { date };
}

/** Converts a unix timestamp (seconds, or milliseconds when >= 1e12) to UTC date/time parts. */
function unixToDateParts(value: number): { date: string; time: string } | undefined {
  if (!Number.isFinite(value)) return undefined;
  const ms = Math.abs(value) >= 1e12 ? value : value * 1000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return undefined;
  const iso = date.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/**
 * Resolves the slot date/time from normalized fields (`date` + `time` / `datetime`),
 * OpenWeather fields (`dt_txt`, unix `dt`) or the daily `id` date string.
 */
function extractDateAndTime(item: UnknownRecord): { date: string; time?: string } | undefined {
  const explicitTime = normalizeTimeValue(item.time);
  const withExplicitTime = (parts: { date: string; time?: string } | undefined) => {
    if (!parts) return undefined;
    const time = parts.time ?? explicitTime;
    return time ? { date: parts.date, time } : { date: parts.date };
  };

  const candidates: unknown[] = [
    item.dt_txt,
    item.date,
    item.datetime,
    item.date_time,
    item.dt,
    item.timestamp,
    // OpenWeather daily items use a date string (or unix dt) in `id`; numeric ids are true ids.
    typeof item.id === 'string' ? item.id : undefined,
  ];

  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) continue;
    if (typeof candidate === 'number') {
      const parts = withExplicitTime(unixToDateParts(candidate));
      if (parts) return parts;
      continue;
    }
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed === '') continue;
      const parsed = withExplicitTime(parseDateLike(trimmed));
      if (parsed) return parsed;
      if (/^\d{9,14}$/.test(trimmed)) {
        const unixParts = withExplicitTime(unixToDateParts(Number(trimmed)));
        if (unixParts) return unixParts;
      }
    }
  }
  return undefined;
}

/**
 * Infers the precision of a slot when the item itself does not declare one. Bucket
 * context wins normally; for flat/untyped lists, an OpenWeather daily-shaped object
 * (`temp`/`feels_like` object with day/min/max keys and no `main` object) is daily.
 */
function inferPrecision(item: UnknownRecord, fallback: SlotPrecision): SlotPrecision {
  const declared = item.precision;
  if (declared === 'hourly' || declared === 'daily') return declared;
  const dailyTemp = isRecord(item.temp) && DAILY_TEMP_KEYS.some((key) => key in (item.temp as UnknownRecord));
  const dailyFeels = isRecord(item.feels_like) && DAILY_TEMP_KEYS.some((key) => key in (item.feels_like as UnknownRecord));
  if (!isRecord(item.main) && (dailyTemp || dailyFeels)) return 'daily';
  return fallback;
}

function extractTempC(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.tempC, item.temp_c);
  if (direct !== undefined) return direct;

  const temp = item.temp;
  if (isRecord(temp)) {
    // OpenWeather daily order: day, max, mid, min, then remaining parts as fallbacks.
    const nested = firstNumber(temp.day, temp.max, temp.mid, temp.min, temp.morn, temp.eve, temp.night, temp.value, temp.avg);
    if (nested !== undefined) return nested;
  } else {
    const flatTemp = toFiniteNumber(temp);
    if (flatTemp !== undefined) return flatTemp;
  }
  if (isRecord(item.main)) {
    const mainTemp = firstNumber(item.main.temp, item.main.temp_c, item.main.tempC);
    if (mainTemp !== undefined) return mainTemp;
  }
  return undefined;
}

function extractFeelsLikeC(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.feelsLikeC, item.feels_like_c);
  if (direct !== undefined) return direct;

  const feels = item.feels_like;
  if (isRecord(feels)) {
    const nested = firstNumber(feels.day, feels.max, feels.mid, feels.min, feels.morn, feels.eve, feels.night, feels.value, feels.avg);
    if (nested !== undefined) return nested;
  } else {
    const flatFeels = toFiniteNumber(feels);
    if (flatFeels !== undefined) return flatFeels;
  }
  const camel = toFiniteNumber(item.feelsLike);
  if (camel !== undefined) return camel;
  if (isRecord(item.main)) {
    const mainFeels = firstNumber(item.main.feels_like, item.main.feelsLike);
    if (mainFeels !== undefined) return mainFeels;
  }
  return undefined;
}

function extractHumidityPct(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.humidityPct, item.humidity_pct);
  if (direct !== undefined) return clamp(direct, 0, 100);
  const flat = firstNumber(item.humidity);
  if (flat !== undefined) return clamp(flat, 0, 100);
  if (isRecord(item.main)) {
    const mainHumidity = firstNumber(item.main.humidity);
    if (mainHumidity !== undefined) return clamp(mainHumidity, 0, 100);
  }
  return undefined;
}

function extractWindKmh(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.windKmh, item.wind_kmh);
  if (direct !== undefined) return direct;
  const wind = isRecord(item.wind) ? item.wind : undefined;
  const ms = firstNumber(item.wind_speed, item.windSpeed, wind?.speed, wind?.speed_ms, wind?.value);
  return ms === undefined ? undefined : round2(ms * MS_TO_KMH);
}

function extractGustKmh(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.gustKmh, item.windGustKmh, item.wind_gust_kmh, item.gust_kmh);
  if (direct !== undefined) return direct;
  const wind = isRecord(item.wind) ? item.wind : undefined;
  const ms = firstNumber(item.wind_gust, item.windGust, item.gust, wind?.gust, wind?.gust_ms);
  return ms === undefined ? undefined : round2(ms * MS_TO_KMH);
}

/**
 * Reads a precipitation amount in mm from either a number, an object such as
 * `{ '3h': 2.4 }` / `{ '1h': 0.4 }` or null/undefined. Prefers the 3-hour accumulation
 * because the hourly provider buckets are 3-hourly.
 */
function extractMm(value: unknown): number | undefined {
  const direct = toFiniteNumber(value);
  if (direct !== undefined) return direct;
  if (isRecord(value)) {
    for (const key of ['3h', '1h', 'value', 'mm', 'amount']) {
      const nested = toFiniteNumber(value[key]);
      if (nested !== undefined) return nested;
    }
    for (const nestedValue of Object.values(value)) {
      const nested = toFiniteNumber(nestedValue);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
}

function extractRainMm(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.rainMm, item.rain_mm);
  if (direct !== undefined) return direct;
  return extractMm(item.rain);
}

function extractSnowMm(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.snowMm, item.snow_mm);
  if (direct !== undefined) return direct;
  return extractMm(item.snow);
}

function extractPrecipProbabilityPct(item: UnknownRecord): number | undefined {
  const direct = firstNumber(item.precipProbabilityPct, item.precip_probability_pct);
  if (direct !== undefined) return clamp(direct, 0, 100);
  const pop = firstNumber(item.pop, item.precipitation_probability, item.precipProb);
  if (pop === undefined || pop < 0) return undefined;
  // OpenWeather `pop` is a 0..1 fraction. Values above 1 are assumed to already be percentages.
  const pct = pop <= 1 ? pop * 100 : pop;
  return round2(clamp(pct, 0, 100));
}

interface WeatherDescriptor {
  condition?: string;
  storm: boolean;
  snow: boolean;
}

function describeWeather(item: UnknownRecord): WeatherDescriptor {
  const explicitCondition = cleanString(item.condition);
  const rawWeather = item.weather;
  const first = Array.isArray(rawWeather) ? rawWeather[0] : isRecord(rawWeather) ? rawWeather : undefined;

  let id: number | undefined;
  let main: string | undefined;
  let description: string | undefined;
  if (isRecord(first)) {
    id = toFiniteNumber(first.id);
    main = cleanString(first.main);
    description = cleanString(first.description);
  } else if (typeof first === 'string') {
    description = cleanString(first);
  } else if (typeof rawWeather === 'string') {
    // Tolerate simplified payloads where `weather` is a plain condition string.
    description = cleanString(rawWeather);
  }

  if (description === undefined) description = cleanString(item.weather_description);
  if (main === undefined) main = cleanString(item.weather_main);

  const condition = explicitCondition ?? description ?? main;
  const haystack = [condition, main, description]
    .filter((part): part is string => part !== undefined)
    .join(' ');

  const stormById = id !== undefined && id >= 200 && id <= 299;
  const stormText = /thunder|storm|lightning/i.test(haystack);
  const snowText = /snow/i.test(haystack);
  return { condition, storm: stormById || stormText, snow: snowText };
}

interface SlotContext {
  locationIndex: number;
  label?: string;
  warnings: string[];
}

function slotPrefix(ctx: SlotContext): string {
  return `Forecast location ${ctx.locationIndex}${ctx.label ? ` (${ctx.label})` : ''}`;
}

function normalizeSlot(raw: unknown, fallbackPrecision: SlotPrecision, ctx: SlotContext, itemIndex: number): NormalizedWeatherSlot | null {
  const prefix = slotPrefix(ctx);
  if (!isRecord(raw)) {
    ctx.warnings.push(`${prefix}: skipped ${fallbackPrecision} item ${itemIndex} (not an object)`);
    return null;
  }

  const dateParts = extractDateAndTime(raw);
  if (!dateParts) {
    ctx.warnings.push(`${prefix}: skipped ${fallbackPrecision} item ${itemIndex} (missing or unparseable date)`);
    return null;
  }

  const explicitPrecision: SlotPrecision | undefined = raw.precision === 'hourly' || raw.precision === 'daily' ? raw.precision : undefined;
  const precision = inferPrecision(raw, fallbackPrecision);

  const tempC = extractTempC(raw);
  const feelsLikeC = extractFeelsLikeC(raw);
  const humidityPct = extractHumidityPct(raw);
  const windKmh = extractWindKmh(raw);
  const gustKmh = extractGustKmh(raw);
  const rainMm = extractRainMm(raw);
  const snowMm = extractSnowMm(raw);
  const precipProbabilityPct = extractPrecipProbabilityPct(raw);
  const descriptor = describeWeather(raw);

  const snow = typeof raw.snow === 'boolean' ? raw.snow : snowMm !== undefined && snowMm > 0 ? true : descriptor.snow;
  const storm = typeof raw.storm === 'boolean' ? raw.storm : descriptor.storm;

  const slot: NormalizedWeatherSlot = { date: dateParts.date, precision };
  // Daily slots omit the time unless the input was already a normalized slot that
  // explicitly declared `precision: 'daily'` and carried a time.
  if (dateParts.time && (precision === 'hourly' || explicitPrecision === 'daily')) slot.time = dateParts.time;
  if (tempC !== undefined) slot.tempC = tempC;
  if (feelsLikeC !== undefined) slot.feelsLikeC = feelsLikeC;
  if (humidityPct !== undefined) slot.humidityPct = humidityPct;
  if (windKmh !== undefined) slot.windKmh = windKmh;
  if (gustKmh !== undefined) slot.gustKmh = gustKmh;
  if (rainMm !== undefined) slot.rainMm = rainMm;
  if (snowMm !== undefined) slot.snowMm = snowMm;
  if (precipProbabilityPct !== undefined) slot.precipProbabilityPct = precipProbabilityPct;
  slot.snow = snow;
  slot.storm = storm;
  if (descriptor.condition !== undefined) slot.condition = descriptor.condition;
  return slot;
}

function locationErrorText(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') return value;
  if (isRecord(value) && typeof value.message === 'string') return value.message;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function parseLocation(rawLocation: unknown, index: number, warnings: string[]): NormalizedForecastLocation | null {
  if (!isRecord(rawLocation)) {
    warnings.push(`Forecast location ${index} is not an object — skipped`);
    return null;
  }

  const id = toFiniteNumber(rawLocation.id);
  const provider = cleanString(rawLocation.provider);
  const label = cleanString(rawLocation.label);
  const locationName = cleanString(rawLocation.location);
  const lat = toFiniteNumber(rawLocation.lat);
  const lon = toFiniteNumber(rawLocation.lon);
  const enabled = typeof rawLocation.enabled === 'boolean' ? rawLocation.enabled : undefined;
  const error = locationErrorText(rawLocation.error);

  const location: NormalizedForecastLocation = { slots: [] };
  if (id !== undefined) location.id = id;
  if (provider !== undefined) location.provider = provider;
  if (label !== undefined) location.label = label;
  if (locationName !== undefined) location.location = locationName;
  if (lat !== undefined) location.lat = lat;
  if (lon !== undefined) location.lon = lon;
  if (enabled !== undefined) location.enabled = enabled;
  if (error !== undefined) location.error = error;

  const ctx: SlotContext = { locationIndex: index, label, warnings };
  const prefix = slotPrefix(ctx);

  if (typeof error === 'string' && error.trim() !== '') {
    warnings.push(`${prefix}: provider reported error: ${error}`);
  }

  // Daily bucket.
  const dailyRaw = rawLocation.daily;
  if (dailyRaw !== undefined && dailyRaw !== null) {
    if (Array.isArray(dailyRaw)) {
      dailyRaw.forEach((item, itemIndex) => {
        const slot = normalizeSlot(item, 'daily', ctx, itemIndex);
        if (slot) location.slots.push(slot);
      });
    } else {
      warnings.push(`${prefix}: "daily" is not an array — ignored`);
    }
  }

  // Hourly / 3-hourly bucket: pick the first non-empty known array, else the first known empty array.
  let hourlyFound = false;
  for (const pass of ['nonEmpty', 'empty'] as const) {
    for (const key of HOURLY_BUCKET_KEYS) {
      const value = rawLocation[key];
      if (!Array.isArray(value)) continue;
      if (pass === 'nonEmpty' && value.length === 0) continue;
      hourlyFound = true;
      value.forEach((item, itemIndex) => {
        const slot = normalizeSlot(item, 'hourly', ctx, itemIndex);
        if (slot) location.slots.push(slot);
      });
      break;
    }
    if (hourlyFound) break;
  }
  if (!hourlyFound) {
    for (const key of HOURLY_BUCKET_KEYS) {
      const value = rawLocation[key];
      if (value !== undefined && value !== null && !Array.isArray(value)) {
        warnings.push(`${prefix}: "${key}" is not an array — ignored`);
      }
    }
  }

  return location;
}

function hasLocationShape(entry: UnknownRecord): boolean {
  if (Array.isArray(entry.daily)) return true;
  if (HOURLY_BUCKET_KEYS.some((key) => Array.isArray(entry[key]))) return true;
  if (entry.forecasts !== undefined) return true;
  return entry.provider !== undefined || entry.label !== undefined || entry.location !== undefined || entry.lat !== undefined || entry.lon !== undefined;
}

function hasAnyRootBucket(entry: UnknownRecord): boolean {
  return entry.daily !== undefined || HOURLY_BUCKET_KEYS.some((key) => entry[key] !== undefined);
}

function looksLikeSlot(entry: UnknownRecord): boolean {
  return (
    entry.precision !== undefined ||
    entry.tempC !== undefined ||
    entry.time !== undefined ||
    typeof entry.date === 'string' ||
    typeof entry.dt_txt === 'string' ||
    entry.dt !== undefined ||
    entry.datetime !== undefined ||
    (typeof entry.id === 'string' && /^\d{4}-\d{2}-\d{2}/.test(entry.id))
  );
}

function forEachEntry(entries: unknown[], handler: (entry: unknown, index: number) => void): void {
  entries.forEach((entry, index) => handler(entry, index));
}

/**
 * Normalizes an Intervals.icu weather forecast payload (or an already-normalized
 * result) into `{ locations, warnings }`. Never throws for malformed input; parsing
 * problems are recorded in `warnings` and the affected location/slot is skipped.
 */
export function normalizeWeatherForecast(raw: unknown): NormalizedWeatherForecast {
  const warnings: string[] = [];
  const locations: NormalizedForecastLocation[] = [];

  if (raw === null || raw === undefined) {
    warnings.push('Weather forecast payload is empty (null or undefined)');
    return { locations, warnings };
  }

  if (Array.isArray(raw)) {
    if (raw.length === 0) return { locations, warnings };
    const hasLocationShapes = raw.some((entry) => isRecord(entry) && hasLocationShape(entry));
    const hasSlotShapes = raw.some((entry) => isRecord(entry) && looksLikeSlot(entry));
    if (hasLocationShapes && !hasSlotShapes) {
      forEachEntry(raw, (entry, index) => {
        const location = parseLocation(entry, index, warnings);
        if (location) locations.push(location);
      });
      return { locations, warnings };
    }
    // Otherwise treat the array as a flat list of weather slots wrapped in one location.
    const ctx: SlotContext = { locationIndex: 0, warnings };
    const slots: NormalizedWeatherSlot[] = [];
    forEachEntry(raw, (entry, index) => {
      const slot = normalizeSlot(entry, 'hourly', ctx, index);
      if (slot) slots.push(slot);
    });
    locations.push({ slots });
    return { locations, warnings };
  }

  if (!isRecord(raw)) {
    warnings.push('Weather forecast payload is not an object');
    return { locations, warnings };
  }

  // Primary shape: { forecasts: [ { id, provider, label, location, daily, list, ... } ] }
  if (raw.forecasts !== undefined && raw.forecasts !== null) {
    if (Array.isArray(raw.forecasts)) {
      if (raw.forecasts.length === 0) {
        warnings.push('Weather forecast response contains no forecast locations');
        return { locations, warnings };
      }
      forEachEntry(raw.forecasts, (entry, index) => {
        const location = parseLocation(entry, index, warnings);
        if (location) locations.push(location);
      });
      return { locations, warnings };
    }
    warnings.push('Weather forecast "forecasts" field is not an array — ignored');
    // Fall through to tolerate root-level buckets next to a malformed `forecasts` value.
  }

  // Already-normalized container: { locations: [ { ..., slots: [...] } ] }
  if (raw.locations !== undefined && raw.locations !== null) {
    if (Array.isArray(raw.locations)) {
      forEachEntry(raw.locations, (entry, index) => {
        const location = parseLocation(entry, index, warnings);
        if (location) locations.push(location);
      });
      return { locations, warnings };
    }
    warnings.push('Weather forecast "locations" field is not an array — ignored');
  }

  // Root-level OpenWeather-style response: { daily, hourly / three_hourly / list, ... }
  if (hasAnyRootBucket(raw)) {
    const location = parseLocation(raw, 0, warnings);
    if (location) locations.push(location);
    return { locations, warnings };
  }

  // A single already-normalized slot object.
  if (looksLikeSlot(raw)) {
    const ctx: SlotContext = { locationIndex: 0, warnings };
    const slot = normalizeSlot(raw, 'hourly', ctx, 0);
    locations.push({ slots: slot ? [slot] : [] });
    return { locations, warnings };
  }

  warnings.push('Weather forecast payload did not contain any forecast locations or slots');
  return { locations, warnings };
}
