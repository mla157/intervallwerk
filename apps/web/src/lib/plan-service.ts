import { randomUUID } from 'node:crypto';
import {
  generatePlan,
  renderWorkout,
  sportFamilyFor,
  type AvailabilityDay,
  type FixedSession,
  type Goal,
  type PlannedSessionDraft,
  type PlanWeek,
} from '@intervallwerk/core';
import { all, audit, addDays, get, localDateString, mondayOf, nowIso, run, setState, weekdayMon0 } from './db';
import { getIntervalsClient, getLatestMetrics, isIntervalsConnected } from './intervals-service';
import { getSettings, startTimeForDate, type AppSettings } from './settings';
import type { ActivityRow, FixedSessionRow, GoalRow, PlanWindowRow, PlannedWorkoutRow } from './types';

/**
 * External IDs written on Intervals.icu workout events created by this app. The legacy
 * `ai-coach:` prefix is still filtered out wherever app-owned workouts must be hidden.
 */
export const WORKOUT_EXTERNAL_ID_PREFIX = 'intervallwerk:';
export const LEGACY_WORKOUT_EXTERNAL_ID_PREFIX = 'ai-coach:';

export function newWorkoutExternalId(): string {
  return `${WORKOUT_EXTERNAL_ID_PREFIX}${randomUUID()}`;
}

export interface GeneratePlanResult {
  windowId: number;
  weeks: number;
  sessions: number;
  alerts: string[];
  startDate: string;
  endDate: string;
}

export interface PublishResult {
  published: number;
  failed: number;
  errors: string[];
  ids: number[];
}

export interface ForecastWeek {
  weekNumber: number;
  startDate: string;
  phase: string;
  focus: string;
  targetLoad: number;
  targetHours: number;
  targetCtl: number;
  isRecoveryWeek: boolean;
  keyStimuli: string[];
  notes: string;
}

export interface PlanMacro {
  startDate?: string;
  endDate?: string;
  weeks: ForecastWeek[];
  alerts?: string[];
}

export function getActivePlanWindow(): PlanWindowRow | null {
  return get<PlanWindowRow>('SELECT * FROM plan_windows WHERE is_active = 1 ORDER BY id DESC LIMIT 1') ?? null;
}

export function getPlanMacro(window?: PlanWindowRow | null): PlanMacro {
  const w = window ?? getActivePlanWindow();
  if (!w) return { weeks: [], alerts: [] };
  try {
    const parsed = JSON.parse(w.macro_json) as PlanMacro | PlanWeek[];
    if (Array.isArray(parsed)) return { weeks: parsed as ForecastWeek[], alerts: [] };
    return { weeks: parsed.weeks ?? [], alerts: parsed.alerts ?? [] };
  } catch {
    return { weeks: [], alerts: [] };
  }
}

export function getAvailabilityInputs(): AvailabilityDay[] {
  const rows = all<{ weekday: number; available: number; max_minutes: number; preferred_time: string | null }>('SELECT * FROM availability ORDER BY weekday');
  if (!rows.length) return [];
  return rows.map((r) => ({
    weekday: r.weekday,
    available: Boolean(r.available),
    maxMinutes: r.max_minutes,
    preferredTime: r.preferred_time ?? undefined,
  }));
}

function mapGoals(startDate: string, endDate: string): Goal[] {
  const rows = all<GoalRow>('SELECT * FROM goals ORDER BY id');
  const goals: Goal[] = rows.map((g) => ({
    id: String(g.id),
    kind: (g.kind as Goal['kind']) ?? 'event',
    title: g.title,
    sport: g.sport ?? undefined,
    date: g.date ?? undefined,
    priority: (g.priority as 'A' | 'B' | 'C' | null) ?? undefined,
    metric: g.metric ?? undefined,
    target: g.target ?? undefined,
    notes: g.notes ?? undefined,
  }));
  // Event/race goals come from the Intervals.icu calendar (RACE_A/B/C), including A goals beyond this window
  // so the planner can show the rolling-window countdown/alert. In-window goals drive periodization and taper.
  const icuRaces = all<{ name: string | null; date: string | null; category: string; type: string | null; notes: string | null; payload_json: string }>(
    `SELECT name, date, category, type, payload_json, NULL AS notes FROM icu_events
     WHERE category IN ('RACE_A','RACE_B','RACE_C') AND date IS NOT NULL AND date >= ?
     ORDER BY date ASC, event_id ASC`,
    startDate,
  );
  for (const r of icuRaces) {
    if (!r.date) continue;
    const priority = r.category === 'RACE_A' ? 'A' : r.category === 'RACE_B' ? 'B' : 'C';
    const exists = goals.some((g) => g.kind === 'event' && g.date === r.date && (g.title === (r.name ?? '') || g.priority === priority));
    if (!exists) {
      let description: string | undefined;
      try {
        const raw = JSON.parse(r.payload_json) as Record<string, unknown>;
        if (typeof raw.description === 'string' && raw.description.trim()) description = raw.description.trim();
      } catch { /* ignore */ }
      goals.push({ kind: 'event', title: r.name || 'Intervals.icu race', date: r.date, priority, sport: r.type ?? undefined, notes: description });
    }
  }
  void endDate;
  return goals;
}

function mapFixedSessions(settings: AppSettings): FixedSession[] {
  const rows = all<FixedSessionRow>('SELECT * FROM fixed_sessions ORDER BY id');
  const fixed: FixedSession[] = rows.map((f) => ({
    id: String(f.id),
    title: f.title,
    sport: f.sport,
    weekday: f.weekday ?? undefined,
    date: f.date ?? undefined,
    startTime: f.start_time ?? undefined,
    durationMin: f.duration_min,
    intensity: (f.intensity as FixedSession['intensity']) ?? 'moderate',
    notes: f.notes ?? undefined,
  }));
  // Existing published app-owned future workouts are locked constraints for a regeneration.
  const today = localDateString();
  const published = all<PlannedWorkoutRow>(
    "SELECT * FROM planned_workouts WHERE status = 'published' AND date >= ? ORDER BY date, id",
    today,
  );
  for (const p of published) {
    fixed.push({
      id: `published-${p.id}`,
      title: p.title,
      sport: p.sport,
      date: p.date,
      startTime: p.start_time ?? undefined,
      durationMin: p.duration_min ?? 60,
      intensity: p.key_session ? 'hard' : p.primary_stimulus === 'recovery' ? 'easy' : 'moderate',
      notes: 'Published app-owned workout (locked until unpublished)',
    });
  }
  void settings;
  return fixed;
}

function isDateInRange(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

export function defaultPlanStart(today = localDateString()): string {
  // Plans start on a Monday so macro weeks and calendar weeks align. If today is Monday, start today.
  return weekdayMon0(today) === 0 ? today : addDays(mondayOf(today), 7);
}

export function generatePlanDraft(input: { weeks: number; startDate?: string }): GeneratePlanResult {
  if (!isIntervalsConnected()) throw new Error('Connect Intervals.icu first — sync your zones and calendar in Settings.');
  const settings = getSettings();
  const startDate = input.startDate && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ? input.startDate : defaultPlanStart();
  const weeks = Math.max(1, Math.min(16, Math.round(Number(input.weeks) || settings.horizonWeeks || 2)));
  const endDate = addDays(startDate, weeks * 7 - 1);
  const metrics = getLatestMetrics();
  const goals = mapGoals(startDate, endDate);
  const fixed = mapFixedSessions(settings);
  const availability = getAvailabilityInputs();

  const plan = generatePlan({
    startDate,
    weeks,
    primarySport: settings.primarySport,
    enabledSports: settings.enabledSports,
    goals,
    availability: availability.length ? availability : undefined,
    fixedSessions: fixed,
    constraints: {
      maxHardDays: settings.maxHardDays,
      rampRate: settings.rampRate,
      restDay: settings.restDay ?? undefined,
      level: 'intermediate',
      indoorAccess: settings.indoorAccess,
    },
    currentCtl: metrics.ctl ?? 45,
    currentAtl: metrics.atl ?? metrics.ctl ?? 45,
    seed: Number(startDate.replaceAll('-', '')) + weeks,
  });

  // Never exceed the 16-week hard cap, even if a core implementation changes.
  const hardEnd = addDays(startDate, 16 * 7 - 1);
  const sessions = plan.sessions.filter((s) => s.date >= startDate && s.date <= endDate && s.date <= hardEnd);
  const createdAt = nowIso();

  // Replace unlocked planner drafts; keep published, completed, locked and manual/fixed items.
  const oldDraftIds = all<{ id: number }>("SELECT id FROM planned_workouts WHERE status = 'draft' AND locked = 0").map((r) => r.id);
  for (const id of oldDraftIds) run('DELETE FROM weather_adjustments WHERE planned_workout_id = ?', id);
  run("DELETE FROM planned_workouts WHERE status = 'draft' AND locked = 0");
  run('UPDATE plan_windows SET is_active = 0');

  const macro: PlanMacro = { startDate, endDate, weeks: plan.weeks as ForecastWeek[], alerts: plan.alerts ?? [] };
  const windowRes = run(
    'INSERT INTO plan_windows (start_date, weeks, macro_json, alerts_json, created_at, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    startDate,
    weeks,
    JSON.stringify(macro),
    JSON.stringify(plan.alerts ?? []),
    createdAt,
  );
  const windowId = windowRes.lastInsertRowid;

  let inserted = 0;
  for (const s of sessions) {
    const fallbackTime = startTimeForDate(s.date, settings, weekdayMon0(s.date));
    insertDraftFromGenerated(windowId, s, s.startTime || fallbackTime, createdAt);
    inserted += 1;
  }

  audit('plan.window_created', { windowId, weeks, startDate, endDate, sessions: inserted, alerts: plan.alerts?.length ?? 0 });
  return { windowId, weeks, sessions: inserted, alerts: plan.alerts ?? [], startDate, endDate };
}

function insertDraftFromGenerated(windowId: number, s: PlannedSessionDraft, startTime: string | null, createdAt: string): number {
  const externalId = newWorkoutExternalId();
  const res = run(
    `INSERT INTO planned_workouts
      (plan_window_id, date, start_time, sport, family, template_id, variant_minutes, indoor, title, purpose, cues_json, why, success_criterion, description, steps_json, duration_min, expected_load, primary_stimulus, key_session, phase, status, source, external_id, locked, weather_adjusted, weather_note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'planner', ?, 0, 0, NULL, ?, ?)`,
    windowId,
    s.date,
    startTime,
    s.sport,
    s.family,
    s.templateId,
    s.variantMinutes,
    s.indoor ? 1 : 0,
    s.title,
    s.purpose ?? null,
    JSON.stringify(s.cues ?? []),
    s.why ?? null,
    s.successCriterion ?? null,
    s.description ?? null,
    JSON.stringify(s.steps ?? []),
    s.durationMin,
    s.expectedLoad ?? null,
    s.primaryStimulus ?? null,
    s.keySession ? 1 : 0,
    s.phase ?? null,
    externalId,
    createdAt,
    createdAt,
  );
  return res.lastInsertRowid;
}

function targetForWorkout(row: PlannedWorkoutRow): 'POWER' | 'PACE' | 'HR' | 'AUTO' | undefined {
  const family = row.family ?? sportFamilyFor(row.sport);
  if (family === 'cycling' || family === 'rowing') return 'POWER';
  if (family === 'running' || family === 'swimming') return 'PACE';
  if (family === 'strength') return undefined;
  if (family === 'generic') return 'AUTO';
  return undefined;
}

export async function publishWorkouts(ids: number[]): Promise<PublishResult> {
  const result: PublishResult = { published: 0, failed: 0, errors: [], ids: [] };
  const client = getIntervalsClient();
  if (!client) {
    result.errors.push('Intervals.icu is not connected.');
    return result;
  }
  const unique = Array.from(new Set(ids));
  const rows = unique
    .map((id) => get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', id))
    .filter((r): r is PlannedWorkoutRow => Boolean(r && r.status === 'draft'));
  if (!rows.length) return result;

  const payloads = rows.map((r) => {
    const target = targetForWorkout(r);
    return {
      category: 'WORKOUT',
      start_date_local: `${r.date}T00:00:00`,
      type: r.family === 'strength' ? 'WeightTraining' : r.sport,
      name: r.title,
      description: r.description ?? '',
      moving_time: Math.round((r.duration_min ?? 60) * 60),
      external_id: r.external_id ?? newWorkoutExternalId(),
      indoor: Boolean(r.indoor),
      ...(target ? { target } : {}),
    };
  });

  let returned: Array<{ id?: number; external_id?: string | null; workout_doc?: unknown }> = [];
  try {
    const res = await client.createEvents(payloads, { upsert: true });
    returned = Array.isArray(res) ? res : [];
  } catch (err) {
    result.failed = rows.length;
    result.errors.push(err instanceof Error ? err.message : 'Could not publish workouts to Intervals.icu');
    audit('workout.publish_failed', { ids: unique, error: result.errors[0] });
    return result;
  }

  const now = nowIso();
  rows.forEach((row, index) => {
    const ev = returned.find((e) => e && row.external_id && e.external_id === row.external_id) ?? returned[index];
    if (ev && ev.id !== undefined && ev.id !== null) {
      run("UPDATE planned_workouts SET status = 'published', icu_event_id = ?, published_at = ?, updated_at = ? WHERE id = ?", Number(ev.id), now, now, row.id);
      audit('workout.published', { workoutId: row.id, icuEventId: ev.id, date: row.date, title: row.title, parsed: Boolean(ev.workout_doc) }, 'planned_workout', row.id);
      result.published += 1;
      result.ids.push(row.id);
    } else {
      result.failed += 1;
      result.errors.push(`Intervals.icu did not return an event ID for "${row.title}" (${row.date}).`);
      audit('workout.publish_failed', { workoutId: row.id, date: row.date }, 'planned_workout', row.id);
    }
  });
  return result;
}

export async function publishAllDrafts(): Promise<PublishResult> {
  const ids = all<{ id: number }>("SELECT id FROM planned_workouts WHERE status = 'draft' ORDER BY date, id").map((r) => r.id);
  return publishWorkouts(ids);
}

export async function unpublishWorkout(id: number): Promise<{ ok: boolean; error?: string }> {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', id);
  if (!row) return { ok: false, error: 'Workout not found' };
  if (row.status === 'draft') return { ok: true };
  if (row.status === 'completed') return { ok: false, error: 'Completed workouts cannot be unpublished.' };
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Intervals.icu is not connected.' };
  try {
    if (row.icu_event_id) await client.deleteEvents([{ id: row.icu_event_id }]);
    run("UPDATE planned_workouts SET status = 'draft', icu_event_id = NULL, published_at = NULL, updated_at = ? WHERE id = ?", nowIso(), id);
    audit('workout.unpublished', { workoutId: id, icuEventId: row.icu_event_id, date: row.date }, 'planned_workout', id);
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Could not unpublish workout';
    audit('workout.unpublish_failed', { workoutId: id, error }, 'planned_workout', id);
    return { ok: false, error };
  }
}

export function toggleLockWorkout(id: number): void {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', id);
  if (!row) return;
  const next = row.locked ? 0 : 1;
  run('UPDATE planned_workouts SET locked = ?, updated_at = ? WHERE id = ?', next, nowIso(), id);
  audit('workout.lock_toggled', { workoutId: id, locked: Boolean(next) }, 'planned_workout', id);
}

export function deletePlannedWorkout(id: number): { ok: boolean; error?: string } {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', id);
  if (!row) return { ok: false, error: 'Workout not found' };
  if (row.status !== 'draft' && row.status !== 'skipped') return { ok: false, error: 'Only draft or skipped sessions can be deleted. Unpublish first.' };
  run('DELETE FROM weather_adjustments WHERE planned_workout_id = ?', id);
  run('DELETE FROM planned_workouts WHERE id = ?', id);
  audit('workout.deleted', { workoutId: id, date: row.date, title: row.title }, 'planned_workout', id);
  return { ok: true };
}

/** Replace a draft's rendered content with a new template rendering (used by weather/readiness adaptation). */
export function updateDraftContent(id: number, patch: Partial<Pick<PlannedWorkoutRow, 'date' | 'start_time' | 'sport' | 'family' | 'template_id' | 'variant_minutes' | 'indoor' | 'title' | 'purpose' | 'cues_json' | 'why' | 'success_criterion' | 'description' | 'steps_json' | 'duration_min' | 'expected_load' | 'primary_stimulus' | 'key_session' | 'weather_adjusted' | 'weather_note'>>): void {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', id);
  if (!row) return;
  const merged = { ...row, ...patch, updated_at: nowIso() };
  run(
    `UPDATE planned_workouts SET date=?, start_time=?, sport=?, family=?, template_id=?, variant_minutes=?, indoor=?, title=?, purpose=?, cues_json=?, why=?, success_criterion=?, description=?, steps_json=?, duration_min=?, expected_load=?, primary_stimulus=?, key_session=?, weather_adjusted=?, weather_note=?, updated_at=? WHERE id=?`,
    merged.date, merged.start_time, merged.sport, merged.family, merged.template_id, merged.variant_minutes, merged.indoor, merged.title, merged.purpose, merged.cues_json, merged.why, merged.success_criterion, merged.description, merged.steps_json, merged.duration_min, merged.expected_load, merged.primary_stimulus, merged.key_session, merged.weather_adjusted, merged.weather_note, merged.updated_at, id,
  );
}

export function workoutPayloadForIcu(r: PlannedWorkoutRow) {
  const target = targetForWorkout(r);
  return {
    category: 'WORKOUT',
    start_date_local: `${r.date}T00:00:00`,
    type: r.family === 'strength' ? 'WeightTraining' : r.sport,
    name: r.title,
    description: r.description ?? '',
    moving_time: Math.round((r.duration_min ?? 60) * 60),
    external_id: r.external_id ?? newWorkoutExternalId(),
    indoor: Boolean(r.indoor),
    ...(target ? { target } : {}),
  };
}

/**
 * "Fit my time": re-render the same stimulus at a different duration (explicit athlete action).
 * Updates a draft locally, or updates the app-owned Intervals.icu event when already published.
 */
export async function fitWorkoutToDuration(workoutId: number, minutes: number): Promise<{ ok: boolean; error?: string }> {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', workoutId);
  if (!row) return { ok: false, error: 'Workout not found.' };
  if (row.locked) return { ok: false, error: 'This session is locked.' };
  if (!['draft', 'published'].includes(row.status)) return { ok: false, error: 'Only draft or published sessions can be adjusted.' };
  if (!row.template_id) return { ok: false, error: 'This session has no template to resize.' };
  const target = Math.max(15, Math.min(240, Math.round(minutes / 5) * 5));
  try {
    const rendered = renderWorkout({ templateId: row.template_id, durationMinutes: target, indoor: Boolean(row.indoor) });
    const original = row;
    const patch: Partial<PlannedWorkoutRow> = {
      variant_minutes: rendered.durationMin,
      duration_min: rendered.durationMin,
      title: rendered.title,
      purpose: rendered.purpose,
      cues_json: JSON.stringify(rendered.cues ?? []),
      why: rendered.why,
      success_criterion: rendered.successCriterion,
      description: rendered.description,
      steps_json: JSON.stringify(rendered.steps ?? []),
      expected_load: rendered.expectedLoad,
      primary_stimulus: rendered.primaryStimulus,
      updated_at: nowIso(),
    };
    updateDraftContent(workoutId, patch);
    if (row.status === 'published') {
      const updated = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', workoutId)!;
      const res = await pushUpdatedWorkout(updated);
      if (!res.ok) {
        updateDraftContent(workoutId, original);
        return { ok: false, error: res.error ?? 'Could not update Intervals.icu.' };
      }
    }
    audit('workout.fit_time', { workoutId, fromMin: row.duration_min, toMin: rendered.durationMin, status: row.status }, 'planned_workout', workoutId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not resize the workout.' };
  }
}

/** Update an already-published app-owned event after an explicit athlete action. */
export async function pushUpdatedWorkout(row: PlannedWorkoutRow): Promise<{ ok: boolean; eventId?: number; error?: string }> {
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Intervals.icu is not connected.' };
  if (!row.icu_event_id) return { ok: false, error: 'Workout has no Intervals.icu event ID.' };
  try {
    const payload = workoutPayloadForIcu(row);
    const saved = await client.updateEvent(row.icu_event_id, payload);
    const eventId = saved?.id ?? row.icu_event_id;
    audit('workout.updated_in_icu', { workoutId: row.id, icuEventId: eventId, date: row.date, title: row.title }, 'planned_workout', row.id);
    return { ok: true, eventId };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Could not update the Intervals.icu event.';
    audit('workout.update_failed', { workoutId: row.id, icuEventId: row.icu_event_id, error }, 'planned_workout', row.id);
    return { ok: false, error };
  }
}

/** Delete an app-owned published event after explicit athlete approval. */
export async function removePublishedWorkout(row: PlannedWorkoutRow): Promise<{ ok: boolean; error?: string }> {
  const client = getIntervalsClient();
  if (!client) return { ok: false, error: 'Intervals.icu is not connected.' };
  if (!row.icu_event_id) return { ok: true };
  try {
    await client.deleteEvents([{ id: row.icu_event_id }]);
    audit('workout.removed_from_icu', { workoutId: row.id, icuEventId: row.icu_event_id, date: row.date, title: row.title }, 'planned_workout', row.id);
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Could not remove the Intervals.icu event.';
    audit('workout.remove_failed', { workoutId: row.id, icuEventId: row.icu_event_id, error }, 'planned_workout', row.id);
    return { ok: false, error };
  }
}

export function getPlannedRange(start: string, end: string): PlannedWorkoutRow[] {
  return all<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE date >= ? AND date <= ? ORDER BY date ASC, start_time ASC, id ASC', start, end);
}

export function getTodayPlanned(date = localDateString()): PlannedWorkoutRow[] {
  return all<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE date = ? ORDER BY id ASC', date);
}

export interface FixedOccurrence {
  id: number;
  title: string;
  sport: string;
  date: string;
  startTime: string | null;
  durationMin: number;
  intensity: string;
  notes: string | null;
  locked: true;
}

export function getFixedOccurrences(start: string, end: string): FixedOccurrence[] {
  const rows = all<FixedSessionRow>('SELECT * FROM fixed_sessions ORDER BY id');
  const out: FixedOccurrence[] = [];
  for (const f of rows) {
    if (f.weekday !== null && f.weekday !== undefined) {
      let cursor = start;
      let guard = 0;
      while (cursor <= end && guard < 200) {
        if (weekdayMon0(cursor) === f.weekday) {
          out.push({ id: f.id, title: f.title, sport: f.sport, date: cursor, startTime: f.start_time, durationMin: f.duration_min, intensity: f.intensity, notes: f.notes, locked: true });
        }
        cursor = addDays(cursor, 1);
        guard += 1;
      }
    } else if (f.date && isDateInRange(f.date, start, end)) {
      out.push({ id: f.id, title: f.title, sport: f.sport, date: f.date, startTime: f.start_time, durationMin: f.duration_min, intensity: f.intensity, notes: f.notes, locked: true });
    }
  }
  return out;
}

export interface ExternalEventItem {
  eventId: number;
  externalId: string | null;
  date: string;
  endDate: string | null;
  category: string;
  type: string | null;
  name: string;
}

export function getExternalEvents(start: string, end: string): ExternalEventItem[] {
  return all<ExternalEventItem>(
    `SELECT event_id AS eventId, external_id AS externalId, date, end_date AS endDate, category, type, name
     FROM icu_events
     WHERE date >= ? AND date <= ? AND category NOT IN ('WORKOUT')
       AND (external_id IS NULL OR (external_id NOT LIKE 'ai-coach:%' AND external_id NOT LIKE 'intervallwerk:%'))
     ORDER BY date ASC`,
    start,
    end,
  );
}

/** Upcoming published/completed sessions with linked activities for history. */
export function getRecentWorkoutsWithActivities(limit = 30): Array<PlannedWorkoutRow & { activity_id: string | null; activity_name: string | null; activity_load: number | null; activity_duration: number | null; feedback_id: number | null; feedback_completion: string | null; feedback_rpe: number | null; feedback_feel: string | null; feedback_pain: number | null; feedback_note: string | null; feedback_pain_area: string | null }> {
  return all(
    `SELECT p.*, a.id AS activity_id, a.name AS activity_name, a.load AS activity_load, a.duration_sec AS activity_duration,
            f.id AS feedback_id, f.completion AS feedback_completion, f.rpe AS feedback_rpe, f.feel AS feedback_feel,
            f.pain AS feedback_pain, f.note AS feedback_note, f.pain_area AS feedback_pain_area
     FROM planned_workouts p
     LEFT JOIN activities a ON a.planned_workout_id = p.id
     LEFT JOIN post_workout_feedback f ON f.activity_id = a.id
     WHERE p.status IN ('published', 'completed')
     ORDER BY p.date DESC, p.id DESC LIMIT ?`,
    limit,
  );
}

export function getRecentActivities(limit = 30): Array<ActivityRow & { feedback_id: number | null }> {
  return all(
    `SELECT a.*, f.id AS feedback_id FROM activities a
     LEFT JOIN post_workout_feedback f ON f.activity_id = a.id
     ORDER BY a.date DESC, a.start_time DESC LIMIT ?`,
    limit,
  );
}

export function setPlanFlash(key: string, value: unknown): void {
  setState(key, JSON.stringify(value));
}
