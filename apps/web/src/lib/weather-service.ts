import {
  applyWeatherToDraft,
  evaluateWeather,
  sportFamilyFor,
  type PlannedSessionDraft,
  type SportFamily,
  type WeatherAction,
  type WeatherEvaluation,
  type WeatherSlot,
  type WeatherTag,
} from '@intervallwerk/core';
import { all, audit, get, getJsonState, localDateString, nowIso, run, setState } from './db';
import { getIntervalsClient, getWeatherState } from './intervals-service';
import { getSettings, startTimeForDate, type AppSettings } from './settings';
import { removePublishedWorkout, pushUpdatedWorkout, updateDraftContent } from './plan-service';
import { weekdayMon0 } from './db';
import type { PlannedWorkoutRow, WeatherAdjustmentRow } from './types';

export const WEATHER_TAG_OPTIONS: Array<{ value: WeatherTag; label: string }> = [
  { value: 'hot', label: 'Hot' },
  { value: 'very_hot', label: 'Very hot' },
  { value: 'cold', label: 'Cold' },
  { value: 'freezing', label: 'Freezing' },
  { value: 'windy', label: 'Windy' },
  { value: 'rain', label: 'Rain' },
  { value: 'storm', label: 'Storm / lightning' },
  { value: 'ice', label: 'Ice / snow' },
  { value: 'poor_air', label: 'Poor air' },
  { value: 'ok', label: 'Weather OK' },
];

export function rowToSessionDraft(row: PlannedWorkoutRow): PlannedSessionDraft {
  let cues: string[] = [];
  let steps: PlannedSessionDraft['steps'] = [];
  try { cues = JSON.parse(row.cues_json ?? '[]'); } catch { /* ignore */ }
  try { steps = JSON.parse(row.steps_json ?? '[]'); } catch { /* ignore */ }
  return {
    date: row.date,
    startTime: row.start_time ?? undefined,
    sport: row.sport,
    family: (row.family ?? sportFamilyFor(row.sport)) as SportFamily,
    templateId: row.template_id ?? '',
    variantMinutes: row.variant_minutes ?? row.duration_min ?? 60,
    indoor: Boolean(row.indoor),
    title: row.title,
    purpose: row.purpose ?? '',
    cues,
    why: row.why ?? '',
    successCriterion: row.success_criterion ?? '',
    description: row.description ?? '',
    steps,
    durationMin: row.duration_min ?? 60,
    expectedLoad: row.expected_load ?? 0,
    primaryStimulus: row.primary_stimulus ?? 'endurance',
    keySession: Boolean(row.key_session),
    phase: (row.phase ?? 'build') as PlannedSessionDraft['phase'],
    weatherAdjusted: Boolean(row.weather_adjusted),
  };
}

export function getWeatherConfig(): ReturnType<typeof getSettings> {
  return getSettings();
}

export function getSelectedLocation(settings = getSettings()) {
  const state = getWeatherState();
  const locs = state.locations ?? [];
  if (!locs.length) return null;
  if (settings.weatherForecastLocationId !== null && settings.weatherForecastLocationId !== undefined) {
    const chosen = locs.find((l) => l.id === settings.weatherForecastLocationId);
    if (chosen) return chosen;
  }
  return locs.find((l) => l.enabled !== false) ?? locs[0];
}

export function locationWeatherSlots(location: NonNullable<ReturnType<typeof getSelectedLocation>>): WeatherSlot[] {
  return (location.slots ?? []).map((s) => ({
    date: s.date,
    time: s.time,
    tempC: s.tempC,
    feelsLikeC: s.feelsLikeC,
    humidityPct: s.humidityPct,
    windKmh: s.windKmh,
    gustKmh: s.gustKmh,
    rainMm: s.rainMm,
    precipProbabilityPct: s.precipProbabilityPct,
    snow: Boolean(s.snow || (s.snowMm ?? 0) > 0),
    storm: s.storm,
    condition: s.condition,
    precision: s.precision ?? (s.time ? 'hourly' : 'daily'),
  }));
}

export function getManualWeatherTags(date: string): WeatherTag[] {
  const row = get<{ tags_json: string }>('SELECT tags_json FROM manual_weather_overrides WHERE date = ?', date);
  if (!row) return [];
  try {
    const tags = JSON.parse(row.tags_json);
    return Array.isArray(tags) ? (tags.filter((t) => WEATHER_TAG_OPTIONS.some((o) => o.value === t)) as WeatherTag[]) : [];
  } catch {
    return [];
  }
}

export function saveManualWeather(date: string, tags: string[]): void {
  const clean = Array.from(new Set(tags.filter((t) => WEATHER_TAG_OPTIONS.some((o) => o.value === t))));
  if (!clean.length) {
    run('DELETE FROM manual_weather_overrides WHERE date = ?', date);
    audit('weather.manual_tags_cleared', { date }, 'weather', date);
    return;
  }
  run(
    'INSERT INTO manual_weather_overrides (date, tags_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(date) DO UPDATE SET tags_json = excluded.tags_json, updated_at = excluded.updated_at',
    date,
    JSON.stringify(clean),
    nowIso(),
  );
  audit('weather.manual_tags_set', { date, tags: clean }, 'weather', date);
}

export function evaluateWeatherForSession(
  session: { date: string; startTime?: string | null; sport: string; indoor?: boolean; primaryStimulus?: string | null; durationMin?: number | null; locked?: boolean; isFixed?: boolean },
  settings = getSettings(),
): WeatherEvaluation | null {
  const location = getSelectedLocation(settings);
  const slots = location ? locationWeatherSlots(location) : [];
  const manualTags = getManualWeatherTags(session.date);
  if (!slots.length && !manualTags.length) return null;
  const startTime = session.startTime ?? startTimeForDate(session.date, settings, weekdayMon0(session.date));
  return evaluateWeather({
    session: {
      date: session.date,
      startTime,
      sport: session.sport,
      indoor: Boolean(session.indoor),
      primaryStimulus: session.primaryStimulus ?? undefined,
      durationMin: session.durationMin ?? undefined,
      isFixed: Boolean(session.isFixed),
      locked: Boolean(session.locked),
      indoorAccess: settings.indoorAccess,
    },
    // A manual tag replaces the forecast for that session/day (e.g. training elsewhere or "weather OK").
    slots: manualTags.length ? [] : slots,
    manualTags,
    sensitivity: settings.weatherSensitivity,
    defaultStartTime: settings.defaultStartTime,
  });
}

/** Fetch a fresh forecast from Intervals.icu and store it; returns true when updated. */
export async function fetchForecastFromIcu(): Promise<boolean> {
  const client = getIntervalsClient();
  if (!client) return false;
  try {
    const forecast = await client.getWeatherForecast();
    const now = nowIso();
    const payload = { fetchedAt: now, locations: forecast.locations ?? [], warnings: forecast.warnings ?? [] };
    setState('weather_forecast_latest', JSON.stringify(payload));
    run('INSERT INTO weather_snapshots (fetched_at, payload_json) VALUES (?, ?)', now, JSON.stringify(payload));
    run('DELETE FROM weather_snapshots WHERE id NOT IN (SELECT id FROM weather_snapshots ORDER BY id DESC LIMIT 12)');
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluate all planned sessions inside the cached forecast window and refresh pending proposals.
 * Never modifies planned_workouts or writes to Intervals.icu.
 */
export async function refreshWeatherProposals(opts?: { fetchForecast?: boolean }): Promise<{ evaluated: number; proposals: number }> {
  const settings = getSettings();
  if (!settings.weatherEnabled) return { evaluated: 0, proposals: 0 };
  if (opts?.fetchForecast !== false) await fetchForecastFromIcu();
  const location = getSelectedLocation(settings);
  const slots = location ? locationWeatherSlots(location) : [];
  const forecastDates = new Set(slots.map((s) => s.date));
  // Manual tags can create proposals even without forecast data.
  const manualDates = all<{ date: string }>('SELECT date FROM manual_weather_overrides').map((r) => r.date);
  for (const d of manualDates) forecastDates.add(d);
  if (!forecastDates.size) return { evaluated: 0, proposals: 0 };

  const dates = Array.from(forecastDates).sort();
  const start = dates[0];
  const end = dates[dates.length - 1];
  const sessions = all<PlannedWorkoutRow>(
    "SELECT * FROM planned_workouts WHERE date >= ? AND date <= ? AND status IN ('draft','published') ORDER BY date, id",
    start,
    end,
  );
  const now = nowIso();
  let proposals = 0;
  for (const row of sessions) {
    // Close active adjustments for this workout before re-evaluating.
    run("UPDATE weather_adjustments SET status = 'superseded', updated_at = ? WHERE planned_workout_id = ? AND status IN ('pending','advisory')", now, row.id);
    if (row.locked) {
      // Locked sessions keep an advisory only; still evaluate so user sees the risk.
    }
    const ev = evaluateWeatherForSession(
      {
        date: row.date,
        startTime: row.start_time,
        sport: row.sport,
        indoor: Boolean(row.indoor),
        primaryStimulus: row.primary_stimulus,
        durationMin: row.duration_min,
        locked: Boolean(row.locked),
      },
      settings,
    );
    if (!ev || ev.level === 0 || ev.action === 'none') continue;
    const status = row.locked ? 'advisory' : 'pending';
    run(
      `INSERT INTO weather_adjustments (planned_workout_id, date, source, level, hazard, rules_json, action, reason, evaluation_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.date,
      getManualWeatherTags(row.date).length ? 'manual_or_forecast' : 'forecast',
      ev.level,
      ev.hazard,
      JSON.stringify(ev.rules ?? []),
      ev.action,
      ev.reason ?? ev.headline ?? null,
      JSON.stringify(ev),
      status,
      now,
      now,
    );
    proposals += 1;
  }
  // Also clear active rows for sessions outside the re-evaluated set that no longer have a hazard? Keep historical rows; superseded above only for current sessions.
  return { evaluated: sessions.length, proposals };
}

export interface ActiveWeatherProposal {
  adjustment: WeatherAdjustmentRow;
  evaluation: WeatherEvaluation | null;
  workout: PlannedWorkoutRow;
}

export function getActiveWeatherProposals(workoutIds?: number[]): ActiveWeatherProposal[] {
  const rows = all<WeatherAdjustmentRow & { p_id: number }>(
    `SELECT w.* FROM weather_adjustments w
     JOIN planned_workouts p ON p.id = w.planned_workout_id
     WHERE w.status IN ('pending','advisory') AND p.status IN ('draft','published')
       AND w.id = (SELECT MAX(w2.id) FROM weather_adjustments w2 WHERE w2.planned_workout_id = w.planned_workout_id AND w2.status IN ('pending','advisory'))
     ORDER BY w.date ASC, w.id ASC`,
  );
  const out: ActiveWeatherProposal[] = [];
  for (const a of rows) {
    if (workoutIds && !workoutIds.includes(a.planned_workout_id ?? -1)) continue;
    const workout = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', a.planned_workout_id);
    if (!workout) continue;
    let evaluation: WeatherEvaluation | null = null;
    try { evaluation = JSON.parse(a.evaluation_json ?? 'null') as WeatherEvaluation; } catch { /* ignore */ }
    out.push({ adjustment: a, evaluation, workout });
  }
  return out;
}

export function getActiveWeatherProposalForWorkout(workoutId: number): ActiveWeatherProposal | null {
  return getActiveWeatherProposals([workoutId])[0] ?? null;
}

export async function applyWeatherAdjustment(workoutId: number): Promise<{ ok: boolean; error?: string }> {
  const proposal = getActiveWeatherProposalForWorkout(workoutId);
  const settings = getSettings();
  if (!proposal) return { ok: false, error: 'No active weather proposal for this workout.' };
  const { adjustment, evaluation, workout } = proposal;
  if (adjustment.status !== 'pending' || workout.locked) return { ok: false, error: 'This weather adjustment cannot be applied.' };
  if (!evaluation) return { ok: false, error: 'Missing weather evaluation.' };
  const now = nowIso();

  if (evaluation.action === 'rest' || (evaluation.action === 'indoor_variant' && !settings.indoorAccess && evaluation.level >= 3)) {
    if (workout.status === 'published') {
      const res = await removePublishedWorkout(workout);
      if (!res.ok) return res;
      run("UPDATE planned_workouts SET status = 'skipped', icu_event_id = NULL, weather_adjusted = 1, weather_note = ?, updated_at = ? WHERE id = ?", evaluation.reason, now, workout.id);
    } else {
      run("UPDATE planned_workouts SET status = 'skipped', weather_adjusted = 1, weather_note = ?, updated_at = ? WHERE id = ?", evaluation.reason, now, workout.id);
    }
    run("UPDATE weather_adjustments SET status = 'approved', updated_at = ? WHERE id = ?", now, adjustment.id);
    audit('weather.applied', { workoutId, action: 'rest', rules: evaluation.rules, date: workout.date }, 'planned_workout', workoutId);
    return { ok: true };
  }

  const original = rowToSessionDraft(workout);
  const nextDraft = applyWeatherToDraft(original, evaluation, { indoorAccess: settings.indoorAccess });
  if (!nextDraft) return { ok: false, error: 'Could not build a weather-adjusted workout.' };

  const patch: Partial<PlannedWorkoutRow> = {
    start_time: nextDraft.startTime ?? workout.start_time,
    template_id: nextDraft.templateId,
    variant_minutes: nextDraft.variantMinutes,
    indoor: nextDraft.indoor ? 1 : 0,
    title: nextDraft.title,
    purpose: nextDraft.purpose,
    cues_json: JSON.stringify(nextDraft.cues ?? []),
    why: nextDraft.why,
    success_criterion: nextDraft.successCriterion,
    description: nextDraft.description,
    steps_json: JSON.stringify(nextDraft.steps ?? []),
    duration_min: nextDraft.durationMin,
    expected_load: nextDraft.expectedLoad,
    primary_stimulus: nextDraft.primaryStimulus,
    key_session: nextDraft.keySession ? 1 : 0,
    weather_adjusted: nextDraft.weatherAdjusted ? 1 : 1,
    weather_note: evaluation.reason,
  };
  updateDraftContent(workoutId, patch);
  const updated = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', workoutId)!;
  if (workout.status === 'published') {
    const res = await pushUpdatedWorkout(updated);
    if (!res.ok) {
      updateDraftContent(workoutId, workout);
      return { ok: false, error: res.error ?? 'Could not update Intervals.icu.' };
    }
  }
  run("UPDATE weather_adjustments SET status = 'approved', updated_at = ? WHERE id = ?", now, adjustment.id);
  audit('weather.applied', { workoutId, action: evaluation.action, rules: evaluation.rules, date: workout.date, from: workout.template_id, to: updated.template_id }, 'planned_workout', workoutId);
  return { ok: true };
}

export function dismissWeatherAdjustment(workoutId: number): void {
  const now = nowIso();
  run("UPDATE weather_adjustments SET status = 'rejected', updated_at = ? WHERE planned_workout_id = ? AND status IN ('pending','advisory')", now, workoutId);
  audit('weather.dismissed', { workoutId }, 'planned_workout', workoutId);
}

export function getWeatherDisplayForDate(date: string, settings = getSettings()): { tempC?: number; feelsLikeC?: number; windKmh?: number; gustKmh?: number; rainMm?: number; condition?: string; time?: string } | null {
  const location = getSelectedLocation(settings);
  if (!location) return null;
  const slots = locationWeatherSlots(location).filter((s) => s.date === date);
  if (!slots.length) return null;
  const startTime = settings.defaultStartTime || '08:00';
  const [h, m] = startTime.split(':').map(Number);
  const target = h * 60 + m;
  const toMin = (t?: string) => {
    if (!t) return 12 * 60;
    const [hh, mm] = t.split(':').map(Number);
    return (hh || 0) * 60 + (mm || 0);
  };
  const best = slots.reduce((a, b) => (Math.abs(toMin(a.time) - target) <= Math.abs(toMin(b.time) - target) ? a : b));
  return { tempC: best.tempC, feelsLikeC: best.feelsLikeC, windKmh: best.windKmh, gustKmh: best.gustKmh, rainMm: best.rainMm, condition: best.condition, time: best.time };
}

export function getForecastWindow(): { start: string | null; end: string | null; fetchedAt: string | null; locationLabel: string | null; slotCount: number } {
  const settings = getSettings();
  const state = getWeatherState();
  const loc = getSelectedLocation(settings);
  if (!loc) return { start: null, end: null, fetchedAt: state.fetchedAt, locationLabel: null, slotCount: 0 };
  const dates = (loc.slots ?? []).map((s) => s.date).filter(Boolean).sort();
  return {
    start: dates[0] ?? null,
    end: dates[dates.length - 1] ?? null,
    fetchedAt: state.fetchedAt,
    locationLabel: loc.label || loc.location || null,
    slotCount: loc.slots?.length ?? 0,
  };
}

/** Map for plan page: latest weather advisory/proposal per workout id. */
export function getWeatherProposalsByWorkout(): Map<number, ActiveWeatherProposal> {
  const m = new Map<number, ActiveWeatherProposal>();
  for (const p of getActiveWeatherProposals()) {
    if (p.workout.id) m.set(p.workout.id, p);
  }
  return m;
}

export function getWeatherNoteForDate(date: string): string | null {
  const settings = getSettings();
  const tags = getManualWeatherTags(date);
  if (tags.length) return `Manual weather: ${tags.map((t) => WEATHER_TAG_OPTIONS.find((o) => o.value === t)?.label ?? t).join(', ')}`;
  const loc = getSelectedLocation(settings);
  if (!loc) return null;
  const slots = (loc.slots ?? []).filter((s) => s.date === date);
  if (!slots.length) return null;
  const sample = slots[Math.min(slots.length - 1, Math.floor(slots.length / 2))];
  const parts: string[] = [];
  if (sample.feelsLikeC !== undefined) parts.push(`feels ${Math.round(sample.feelsLikeC)}°C`);
  if (sample.gustKmh !== undefined) parts.push(`gusts ${Math.round(sample.gustKmh)} km/h`);
  if (sample.rainMm !== undefined && sample.rainMm > 0) parts.push(`rain ${sample.rainMm.toFixed(1)} mm`);
  if (sample.condition) parts.push(sample.condition);
  return parts.join(' · ') || null;
}

void localDateString;
void setState;
void getJsonState;
