import {
  IntervalsClient,
  type IcuActivity,
  type IcuAthlete,
  type IcuEvent,
  type IcuEventPayload,
  type IcuSportSetting,
  type IcuWellness,
  type NormalizedForecastLocation,
} from '@intervallwerk/integrations';
import { randomUUID } from 'node:crypto';
import { sportFamilyFor } from '@intervallwerk/core';
import { all, audit, addDays, get, getJsonState, localDateString, nowIso, run, setState } from './db';
import { decryptSecret, encryptSecret } from './crypto';

/**
 * External IDs written on Intervals.icu events created by this app. New goals use the
 * Intervallwerk prefix; the legacy `ai-coach-goal:` prefix stays recognised so goals
 * created before the rename remain app-owned (editable/removable here).
 */
export const GOAL_EXTERNAL_ID_PREFIX = 'intervallwerk-goal:';
export const LEGACY_GOAL_EXTERNAL_ID_PREFIX = 'ai-coach-goal:';

export function isAppOwnedGoalExternalId(externalId: string | null | undefined): externalId is string {
  return typeof externalId === 'string' && (externalId.startsWith(GOAL_EXTERNAL_ID_PREFIX) || externalId.startsWith(LEGACY_GOAL_EXTERNAL_ID_PREFIX));
}

export interface IntervalsConnectionRow {
  id: number;
  api_key_encrypted: string | null;
  athlete_id: string | null;
  athlete_name: string | null;
  status: string;
  last_sync_at: string | null;
  last_error: string | null;
  timezone: string | null;
  weight: number | null;
  resting_hr: number | null;
  fahrenheit: number;
  updated_at: string | null;
}

export interface WeatherState {
  fetchedAt: string | null;
  locations: NormalizedForecastLocation[];
  warnings: string[];
}

export interface SyncSummary {
  ok: boolean;
  activities: number;
  wellness: number;
  events: number;
  weatherLocations: number;
  weatherSlots: number;
  matched: number;
  warnings: string[];
  error?: string;
}

export interface WeatherConfigLocation {
  id?: number;
  provider?: string;
  location?: string;
  label?: string;
  lat?: number;
  lon?: number;
  enabled?: boolean;
}

export function getIntervalsConnection(): IntervalsConnectionRow | null {
  return get<IntervalsConnectionRow>('SELECT * FROM intervals_connection WHERE id = 1') ?? null;
}

export function isIntervalsConnected(): boolean {
  const row = getIntervalsConnection();
  return Boolean(row?.api_key_encrypted && row.status === 'connected');
}

export function intervalsBaseUrl(): string {
  return (process.env.INTERVALS_BASE_URL || 'https://intervals.icu/api/v1').replace(/\/+$/, '');
}

export function getIntervalsClient(apiKeyOverride?: string): IntervalsClient | null {
  const row = getIntervalsConnection();
  const key = apiKeyOverride ?? decryptSecret(row?.api_key_encrypted);
  if (!key) return null;
  return new IntervalsClient({ apiKey: key, baseUrl: intervalsBaseUrl(), athleteId: '0' });
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Unknown Intervals.icu error';
}

export async function testIntervalsKey(apiKey: string): Promise<{ ok: true; athlete: IcuAthlete } | { ok: false; error: string }> {
  const clean = apiKey.trim();
  if (!clean) return { ok: false, error: 'Paste your Intervals.icu API key first.' };
  const client = new IntervalsClient({ apiKey: clean, baseUrl: intervalsBaseUrl(), athleteId: '0' });
  try {
    return await client.testConnection();
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function connectIntervals(apiKey: string, opts?: { sync?: boolean }): Promise<{ ok: boolean; error?: string }> {
  const clean = apiKey.trim();
  if (!clean) return { ok: false, error: 'Paste your Intervals.icu API key first.' };
  const client = new IntervalsClient({ apiKey: clean, baseUrl: intervalsBaseUrl(), athleteId: '0' });
  try {
    const athlete = await client.getAthlete();
    const now = nowIso();
    run(
      `INSERT INTO intervals_connection (id, api_key_encrypted, athlete_id, athlete_name, status, last_error, timezone, weight, resting_hr, fahrenheit, updated_at)
       VALUES (1, ?, ?, ?, 'connected', NULL, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET api_key_encrypted = excluded.api_key_encrypted, athlete_id = excluded.athlete_id,
         athlete_name = excluded.athlete_name, status = 'connected', last_error = NULL, timezone = excluded.timezone,
         weight = excluded.weight, resting_hr = excluded.resting_hr, fahrenheit = excluded.fahrenheit, updated_at = excluded.updated_at`,
      encryptSecret(clean),
      athlete.id ?? null,
      athlete.name ?? athlete.firstname ?? 'Athlete',
      athlete.timezone ?? null,
      athlete.icu_weight ?? athlete.weight ?? null,
      athlete.icu_resting_hr ?? null,
      athlete.fahrenheit ? 1 : 0,
      now,
    );
    audit('intervals.connected', { athleteId: athlete.id, name: athlete.name });
    if (opts?.sync !== false) {
      const sync = await syncAllData();
      if (!sync.ok) return { ok: true, error: sync.error };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export function disconnectIntervals(): void {
  const row = getIntervalsConnection();
  if (!row) return;
  run("UPDATE intervals_connection SET api_key_encrypted = NULL, status = 'disconnected', last_error = NULL, updated_at = ? WHERE id = 1", nowIso());
  audit('intervals.disconnected');
}

function saveSportSettings(settings: IcuSportSetting[]): void {
  run('DELETE FROM sport_settings');
  for (const s of settings) {
    if (s.id === undefined || s.id === null) continue;
    run(
      `INSERT INTO sport_settings (id, types_json, ftp, indoor_ftp, lthr, max_hr, threshold_pace, pace_units, payload_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      s.id,
      JSON.stringify(s.types ?? []),
      s.ftp ?? null,
      s.indoor_ftp ?? null,
      s.lthr ?? null,
      s.max_hr ?? null,
      s.threshold_pace ?? null,
      s.pace_units ?? null,
      JSON.stringify(s),
      s.updated ?? nowIso(),
    );
  }
}

function saveActivities(rows: IcuActivity[], syncedAt: string): number {
  let n = 0;
  for (const a of rows) {
    if (!a?.id) continue;
    const start = a.start_date_local ?? '';
    run(
      `INSERT INTO activities (id, date, start_time, sport, name, duration_sec, load, raw_json, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET date = excluded.date, start_time = excluded.start_time, sport = excluded.sport,
         name = excluded.name, duration_sec = excluded.duration_sec, load = excluded.load, raw_json = excluded.raw_json, synced_at = excluded.synced_at`,
      String(a.id),
      start.slice(0, 10),
      start.length >= 16 ? start.slice(11, 16) : null,
      a.type ?? '',
      a.name ?? '',
      a.moving_time ?? a.elapsed_time ?? null,
      a.icu_training_load ?? null,
      JSON.stringify(a),
      syncedAt,
    );
    n += 1;
  }
  return n;
}

function saveWellness(rows: IcuWellness[], syncedAt: string): number {
  let n = 0;
  for (const w of rows) {
    if (!w?.id) continue;
    run(
      `INSERT INTO wellness_daily (date, raw_json, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET raw_json = excluded.raw_json, synced_at = excluded.synced_at`,
      String(w.id).slice(0, 10),
      JSON.stringify(w),
      syncedAt,
    );
    n += 1;
  }
  return n;
}

function saveEvents(rows: IcuEvent[], oldest: string, newest: string, syncedAt: string): number {
  run('DELETE FROM icu_events WHERE date >= ? AND date <= ?', oldest, newest);
  let n = 0;
  for (const e of rows) {
    if (e?.id === undefined || e?.id === null) continue;
    const start = e.start_date_local ?? '';
    run(
      `INSERT OR REPLACE INTO icu_events (event_id, external_id, date, end_date, category, type, name, payload_json, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      Number(e.id),
      e.external_id ?? null,
      start.slice(0, 10) || null,
      e.end_date_local ? String(e.end_date_local).slice(0, 10) : start.slice(0, 10) || null,
      e.category ?? null,
      e.type ?? null,
      e.name ?? null,
      JSON.stringify(e),
      syncedAt,
    );
    n += 1;
  }
  return n;
}

export async function syncAllData(): Promise<SyncSummary> {
  const row = getIntervalsConnection();
  const client = getIntervalsClient();
  const empty: SyncSummary = { ok: false, activities: 0, wellness: 0, events: 0, weatherLocations: 0, weatherSlots: 0, matched: 0, warnings: [] };
  if (!row?.api_key_encrypted || !client) return { ...empty, error: 'Intervals.icu is not connected.' };
  const now = nowIso();
  const today = localDateString();
  const warnings: string[] = [];
  const summary: SyncSummary = { ...empty, ok: true };
  try {
    // Athlete + sport settings
    const athlete = await client.getAthlete();
    run(
      `UPDATE intervals_connection SET athlete_id = COALESCE(?, athlete_id), athlete_name = COALESCE(?, athlete_name),
        timezone = COALESCE(?, timezone), weight = COALESCE(?, weight), resting_hr = COALESCE(?, resting_hr),
        fahrenheit = ?, status = 'connected', updated_at = ? WHERE id = 1`,
      athlete.id ?? null,
      athlete.name ?? athlete.firstname ?? null,
      athlete.timezone ?? null,
      athlete.icu_weight ?? athlete.weight ?? null,
      athlete.icu_resting_hr ?? null,
      athlete.fahrenheit ? 1 : 0,
      now,
    );
    const sportSettings = await client.getSportSettings();
    saveSportSettings(sportSettings ?? []);

    // Activities (180 days)
    const activities = await client.listActivities(addDays(today, -180), today);
    summary.activities = saveActivities(activities ?? [], now);

    // Wellness (180 days)
    const wellness = await client.listWellness(addDays(today, -180), today);
    summary.wellness = saveWellness(wellness ?? [], now);

    // Calendar: wide range so goals/races up to a year ahead are read from Intervals.icu.
    // Planning still enforces the hard 16-week horizon separately.
    const evOldest = addDays(today, -30);
    const evNewest = addDays(today, 365);
    const events = await client.listEvents(evOldest, evNewest);
    summary.events = saveEvents(events ?? [], evOldest, evNewest, now);

    // Weather config + forecast (non-fatal)
    try {
      const config = await client.getWeatherConfig();
      setState('weather_config', JSON.stringify(config?.forecasts ?? []));
    } catch (err) {
      warnings.push(`Weather config unavailable: ${errorMessage(err)}`);
    }
    try {
      const forecast = await client.getWeatherForecast();
      const locations = forecast.locations ?? [];
      const forecastWarnings = forecast.warnings ?? [];
      summary.weatherLocations = locations.length;
      summary.weatherSlots = locations.reduce((acc, loc) => acc + (loc.slots?.length ?? 0), 0);
      const payload: WeatherState = { fetchedAt: now, locations, warnings: forecastWarnings };
      setState('weather_forecast_latest', JSON.stringify(payload));
      run('INSERT INTO weather_snapshots (fetched_at, payload_json) VALUES (?, ?)', now, JSON.stringify(payload));
      run('DELETE FROM weather_snapshots WHERE id NOT IN (SELECT id FROM weather_snapshots ORDER BY id DESC LIMIT 12)');
      warnings.push(...forecastWarnings.slice(0, 3));
    } catch (err) {
      warnings.push(`Weather forecast unavailable: ${errorMessage(err)}`);
    }

    // Link completed activities to planned workouts.
    summary.matched = matchActivitiesToPlanned();

    // Fetch actual weather summaries for recent outdoor activities (bounded).
    try {
      const recent = all<{ id: string; sport: string }>(
        "SELECT id, sport FROM activities WHERE date >= ? AND weather_json IS NULL ORDER BY date DESC LIMIT 6",
        addDays(today, -7),
      );
      for (const a of recent) {
        try {
          const ws = await client.getActivityWeatherSummary(a.id);
          run('UPDATE activities SET weather_json = ? WHERE id = ?', JSON.stringify(ws ?? null), a.id);
        } catch {
          run('UPDATE activities SET weather_json = ? WHERE id = ?', 'null', a.id);
        }
      }
    } catch {
      // non-fatal
    }

    run("UPDATE intervals_connection SET last_sync_at = ?, last_error = NULL, status = 'connected' WHERE id = 1", now);
    summary.warnings = warnings;
    summary.ok = true;
    audit('sync.completed', {
      activities: summary.activities,
      wellness: summary.wellness,
      events: summary.events,
      weatherLocations: summary.weatherLocations,
      matched: summary.matched,
      warnings: warnings.length,
    });
    return summary;
  } catch (err) {
    const message = errorMessage(err);
    run("UPDATE intervals_connection SET last_error = ?, updated_at = ? WHERE id = 1", message, now);
    audit('sync.failed', { error: message });
    return { ...summary, ok: false, error: message, warnings };
  }
}

export function matchActivitiesToPlanned(): number {
  const today = localDateString();
  const planned = all<{ id: number; date: string; family: string | null; sport: string }>(
    `SELECT id, date, family, sport FROM planned_workouts
     WHERE date >= ? AND date <= ? AND status IN ('published', 'completed') AND icu_event_id IS NOT NULL
     ORDER BY date ASC, id ASC`,
    addDays(today, -14),
    today,
  );
  let matched = 0;
  for (const p of planned) {
    const already = get<{ id: string }>('SELECT id FROM activities WHERE planned_workout_id = ? LIMIT 1', p.id);
    if (already) {
      if (get<{ status: string }>('SELECT status FROM planned_workouts WHERE id = ?', p.id)?.status !== 'completed') {
        run("UPDATE planned_workouts SET status = 'completed', updated_at = ? WHERE id = ?", nowIso(), p.id);
      }
      continue;
    }
    const candidates = all<{ id: string; sport: string; start_time: string | null }>(
      `SELECT id, sport, start_time FROM activities
       WHERE date = ? AND planned_workout_id IS NULL`,
      p.date,
    );
    const family = p.family ?? sportFamilyFor(p.sport);
    const chosen = candidates.find((c) => sportFamilyFor(c.sport) === family) ?? null;
    if (!chosen) continue;
    run('UPDATE activities SET planned_workout_id = ? WHERE id = ?', p.id, chosen.id);
    run("UPDATE planned_workouts SET status = 'completed', updated_at = ? WHERE id = ?", nowIso(), p.id);
    audit('activity.matched', { activityId: chosen.id, plannedWorkoutId: p.id, date: p.date });
    matched += 1;
  }
  return matched;
}

/* -------------------------------------------------------------------------- */
/*  Goals / race events read from and written to Intervals.icu                */
/* -------------------------------------------------------------------------- */

export interface IcuGoal {
  eventId: number;
  externalId: string | null;
  title: string;
  date: string;
  category: 'RACE_A' | 'RACE_B' | 'RACE_C';
  priority: 'A' | 'B' | 'C';
  sport: string;
  notes: string | null;
  ownedByApp: boolean;
}

export interface IcuGoalInput {
  title: string;
  date: string;
  priority: 'A' | 'B' | 'C';
  sport: string;
  notes?: string;
}

type IcuEventRow = {
  event_id: number;
  external_id: string | null;
  date: string | null;
  end_date: string | null;
  category: string | null;
  type: string | null;
  name: string | null;
  payload_json: string;
};

function priorityFromCategory(category: string | null | undefined): 'A' | 'B' | 'C' | null {
  if (category === 'RACE_A') return 'A';
  if (category === 'RACE_B') return 'B';
  if (category === 'RACE_C') return 'C';
  return null;
}

function categoryFromPriority(priority: string): 'RACE_A' | 'RACE_B' | 'RACE_C' {
  if (priority === 'B') return 'RACE_B';
  if (priority === 'C') return 'RACE_C';
  return 'RACE_A';
}

/** Race/event goals come from the Intervals.icu calendar (RACE_A/B/C), read out of the synced event cache. */
export function getIcuGoals(opts: { upcomingOnly?: boolean } = {}): IcuGoal[] {
  const today = localDateString();
  const rows = all<IcuEventRow>(
    `SELECT event_id, external_id, date, end_date, category, type, name, payload_json
     FROM icu_events
     WHERE category IN ('RACE_A','RACE_B','RACE_C') AND date IS NOT NULL AND date != ''
     ORDER BY date ASC, event_id ASC`,
  );
  const out: IcuGoal[] = [];
  for (const row of rows) {
    const priority = priorityFromCategory(row.category);
    if (!priority) continue;
    if (opts.upcomingOnly && row.date! < today) continue;
    let raw: Record<string, unknown> = {};
    try { raw = JSON.parse(row.payload_json) as Record<string, unknown>; } catch { /* ignore */ }
    const notes = typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : null;
    out.push({
      eventId: row.event_id,
      externalId: row.external_id,
      title: row.name || (typeof raw.name === 'string' ? raw.name : 'Race goal'),
      date: row.date!,
      category: row.category as IcuGoal['category'],
      priority,
      sport: row.type || (typeof raw.type === 'string' ? raw.type : 'Ride'),
      notes,
      ownedByApp: isAppOwnedGoalExternalId(row.external_id),
    });
  }
  return out;
}

function cacheIcuEvent(eventId: number, externalId: string | null, input: { title: string; date: string; priority: 'A' | 'B' | 'C'; sport: string; notes?: string }, raw?: Record<string, unknown>): void {
  const now = nowIso();
  const category = categoryFromPriority(input.priority);
  const payload = {
    ...(raw ?? {}),
    id: eventId,
    external_id: externalId,
    category,
    start_date_local: `${input.date}T00:00:00`,
    type: input.sport,
    name: input.title,
    description: input.notes ?? '',
  };
  run(
    `INSERT OR REPLACE INTO icu_events (event_id, external_id, date, end_date, category, type, name, payload_json, synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    eventId,
    externalId,
    input.date,
    input.date,
    category,
    input.sport,
    input.title,
    JSON.stringify(payload),
    now,
  );
}

function cleanGoalInput(input: IcuGoalInput): { ok: true; value: Required<IcuGoalInput> } | { ok: false; error: string } {
  const title = (input.title ?? '').trim();
  const date = (input.date ?? '').trim();
  const priority = input.priority;
  const sport = (input.sport ?? '').trim() || 'Ride';
  if (!title) return { ok: false, error: 'Goal title is required.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: 'A valid goal date (YYYY-MM-DD) is required.' };
  if (!['A', 'B', 'C'].includes(priority)) return { ok: false, error: 'Priority must be A, B or C.' };
  return { ok: true, value: { title, date, priority, sport, notes: (input.notes ?? '').trim() } };
}

/**
 * Add an event/race goal to the Intervals.icu calendar (explicit athlete action on the Goals page).
 * Uses RACE_A/B/C category and an app-owned external_id so only app-created goals can be changed here later.
 */
export async function createIcuGoal(input: IcuGoalInput): Promise<{ ok: true; goal: IcuGoal } | { ok: false; error: string }> {
  const clean = cleanGoalInput(input);
  if (!clean.ok) return clean;
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Connect Intervals.icu in Settings to add event goals to your calendar.' };
  const v = clean.value;
  const externalId = `${GOAL_EXTERNAL_ID_PREFIX}${randomUUID()}`;
  const payload: IcuEventPayload = {
    category: categoryFromPriority(v.priority),
    start_date_local: `${v.date}T00:00:00`,
    type: v.sport,
    name: v.title,
    description: v.notes || '',
    external_id: externalId,
  };
  try {
    const returned = await client.createEvents([payload], { upsert: false });
    const ev = Array.isArray(returned) ? returned[0] : null;
    if (!ev || ev.id === undefined || ev.id === null) {
      return { ok: false, error: 'Intervals.icu did not return an event ID for the new goal; sync and check your calendar before retrying.' };
    }
    const eventId = Number(ev.id);
    cacheIcuEvent(eventId, externalId, v, { ...payload, ...(ev as Record<string, unknown>) });
    audit('icu_goal.created', { eventId, title: v.title, date: v.date, priority: v.priority, sport: v.sport }, 'icu_goal', eventId);
    return {
      ok: true,
      goal: { eventId, externalId, title: v.title, date: v.date, category: categoryFromPriority(v.priority), priority: v.priority, sport: v.sport, notes: v.notes || null, ownedByApp: true },
    };
  } catch (err) {
    const error = errorMessage(err);
    audit('icu_goal.create_failed', { title: v.title, date: v.date, error });
    return { ok: false, error };
  }
}

/** Edit an event goal previously created by this app. External Intervals.icu races stay read-only here. */
export async function updateIcuGoal(eventId: number, input: IcuGoalInput): Promise<{ ok: true; goal: IcuGoal } | { ok: false; error: string }> {
  const clean = cleanGoalInput(input);
  if (!clean.ok) return clean;
  const existing = get<IcuEventRow>('SELECT * FROM icu_events WHERE event_id = ?', eventId);
  if (!existing) return { ok: false, error: 'Goal not found. Sync from Intervals.icu and try again.' };
  if (!isAppOwnedGoalExternalId(existing.external_id)) {
    return { ok: false, error: 'This race was created in Intervals.icu; edit it there. Only goals added from this page can be changed here.' };
  }
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Connect Intervals.icu in Settings to edit event goals.' };
  const v = clean.value;
  const payload: IcuEventPayload = {
    category: categoryFromPriority(v.priority),
    start_date_local: `${v.date}T00:00:00`,
    type: v.sport,
    name: v.title,
    description: v.notes || '',
    external_id: existing.external_id,
  };
  try {
    const saved = await client.updateEvent(eventId, payload);
    cacheIcuEvent(eventId, existing.external_id, v, { ...payload, ...(saved as Record<string, unknown>) });
    audit('icu_goal.updated', { eventId, title: v.title, date: v.date, priority: v.priority }, 'icu_goal', eventId);
    return {
      ok: true,
      goal: { eventId, externalId: existing.external_id, title: v.title, date: v.date, category: categoryFromPriority(v.priority), priority: v.priority, sport: v.sport, notes: v.notes || null, ownedByApp: true },
    };
  } catch (err) {
    const error = errorMessage(err);
    audit('icu_goal.update_failed', { eventId, error }, 'icu_goal', eventId);
    return { ok: false, error };
  }
}

/** Remove an event goal previously created by this app from Intervals.icu. External races cannot be deleted here. */
export async function deleteIcuGoal(eventId: number): Promise<{ ok: boolean; error?: string }> {
  const existing = get<IcuEventRow>('SELECT * FROM icu_events WHERE event_id = ?', eventId);
  if (!existing) return { ok: false, error: 'Goal not found.' };
  if (!isAppOwnedGoalExternalId(existing.external_id)) {
    return { ok: false, error: 'This race was created in Intervals.icu and can only be removed there.' };
  }
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Connect Intervals.icu in Settings to remove event goals.' };
  try {
    await client.deleteEvents([{ id: eventId }]);
    run('DELETE FROM icu_events WHERE event_id = ?', eventId);
    audit('icu_goal.deleted', { eventId, title: existing.name, date: existing.date }, 'icu_goal', eventId);
    return { ok: true };
  } catch (err) {
    const error = errorMessage(err);
    audit('icu_goal.delete_failed', { eventId, error }, 'icu_goal', eventId);
    return { ok: false, error };
  }
}

export function getWeatherState(): WeatherState {
  return getJsonState<WeatherState>('weather_forecast_latest', { fetchedAt: null, locations: [], warnings: [] });
}

export function getWeatherConfigLocations(): WeatherConfigLocation[] {
  return getJsonState<WeatherConfigLocation[]>('weather_config', []);
}

export function getLatestMetrics(): { ctl: number | null; atl: number | null; rampRate: number | null; hrv: number | null; restingHR: number | null; sleepSecs: number | null; weight: number | null } {
  const rows = all<{ raw_json: string }>('SELECT raw_json FROM wellness_daily ORDER BY date DESC LIMIT 1');
  if (!rows.length) return { ctl: null, atl: null, rampRate: null, hrv: null, restingHR: null, sleepSecs: null, weight: null };
  try {
    const w = JSON.parse(rows[0].raw_json) as IcuWellness;
    return {
      ctl: w.ctl ?? null,
      atl: w.atl ?? null,
      rampRate: w.rampRate ?? null,
      hrv: w.hrv ?? w.hrvSDNN ?? null,
      restingHR: w.restingHR ?? null,
      sleepSecs: w.sleepSecs ?? null,
      weight: w.weight ?? null,
    };
  } catch {
    return { ctl: null, atl: null, rampRate: null, hrv: null, restingHR: null, sleepSecs: null, weight: null };
  }
}

export function getSportSettingsCached(): IcuSportSetting[] {
  return all<{ payload_json: string }>('SELECT payload_json FROM sport_settings ORDER BY id').map((r) => {
    try {
      return JSON.parse(r.payload_json) as IcuSportSetting;
    } catch {
      return {} as IcuSportSetting;
    }
  });
}

export function findSportSettingFor(icuType: string): IcuSportSetting | null {
  const settings = getSportSettingsCached();
  const family = sportFamilyFor(icuType);
  return (
    settings.find((s) => (s.types ?? []).includes(icuType)) ??
    settings.find((s) => (s.types ?? []).some((t) => sportFamilyFor(t) === family)) ??
    null
  );
}
