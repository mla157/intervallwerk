import {
  computeReadiness,
  listTemplates,
  renderWorkout,
  type Checkin,
  type ReadinessResult,
  type WellnessDay,
} from '@intervallwerk/core';
import { all, audit, get, localDateString, nowIso, run } from './db';
import { updateDraftContent, getFixedOccurrences } from './plan-service';
import type { PlannedWorkoutRow, ReadinessRow } from './types';

export interface CheckinRow {
  date: string;
  sleep_quality: number | null;
  energy: number | null;
  soreness: number | null;
  stress: number | null;
  illness: number;
  pain: number;
  pain_area: string | null;
  comments: string | null;
  updated_at: string;
}

export function getWellnessHistory(throughDate = localDateString(), days = 150): WellnessDay[] {
  const rows = all<{ date: string; raw_json: string }>(
    'SELECT date, raw_json FROM wellness_daily WHERE date <= ? ORDER BY date DESC LIMIT ?',
    throughDate,
    days,
  );
  return rows
    .map((r) => {
      try {
        const raw = JSON.parse(r.raw_json) as Record<string, unknown>;
        return { ...raw, date: r.date } as unknown as WellnessDay;
      } catch {
        return { date: r.date } as WellnessDay;
      }
    })
    .reverse();
}

export function getCheckinRow(date = localDateString()): CheckinRow | null {
  return get<CheckinRow>('SELECT * FROM checkins WHERE date = ?', date) ?? null;
}

export function toCoreCheckin(row: CheckinRow | null): Checkin | undefined {
  if (!row) return undefined;
  const c: Checkin = {};
  if (row.sleep_quality && row.sleep_quality >= 1 && row.sleep_quality <= 5) c.sleepQuality = row.sleep_quality as Checkin['sleepQuality'];
  if (row.energy && row.energy >= 1 && row.energy <= 5) c.energy = row.energy as Checkin['energy'];
  if (row.soreness && row.soreness >= 1 && row.soreness <= 5) c.soreness = row.soreness as Checkin['soreness'];
  if (row.stress && row.stress >= 1 && row.stress <= 5) c.stress = row.stress as Checkin['stress'];
  if (row.illness) c.illness = true;
  if (row.pain) c.pain = true;
  if (row.pain_area) c.painArea = row.pain_area;
  if (row.comments) c.comments = row.comments;
  return c;
}

export function computeAndStoreReadiness(date = localDateString()): ReadinessResult {
  const existing = get<ReadinessRow>('SELECT * FROM readiness_daily WHERE date = ?', date);
  const override = existing?.override && ['green', 'amber', 'red'].includes(existing.override) ? (existing.override as 'green' | 'amber' | 'red') : undefined;
  const history = getWellnessHistory(date);
  const checkinRow = getCheckinRow(date);
  let checkin = toCoreCheckin(checkinRow);
  // Honest feedback loop: a pain flag in the last 48 h overrides readiness to rest until the athlete resolves it.
  const cutoff = new Date(Date.now() - 48 * 3_600_000).toISOString();
  const recentPain = get<{ pain: number; created_at: string }>('SELECT pain, created_at FROM post_workout_feedback WHERE pain = 1 AND created_at >= ? ORDER BY id DESC LIMIT 1', cutoff);
  if (recentPain && !checkin?.pain) {
    checkin = { ...(checkin ?? {}), pain: true, painArea: checkin?.painArea ?? 'flagged in post-workout feedback' };
  }
  const result = computeReadiness({ date, history, checkin, override });
  run(
    `INSERT INTO readiness_daily (date, score, status, confidence, action_ceiling, drivers_json, components_json, flags_json, summary, override, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET score=excluded.score, status=excluded.status, confidence=excluded.confidence, action_ceiling=excluded.action_ceiling,
       drivers_json=excluded.drivers_json, components_json=excluded.components_json, flags_json=excluded.flags_json, summary=excluded.summary,
       override=excluded.override, updated_at=excluded.updated_at`,
    date,
    result.score,
    result.status,
    result.confidence,
    result.actionCeiling,
    JSON.stringify(result.drivers),
    JSON.stringify(result.components),
    JSON.stringify(result.flags),
    result.summary,
    override ?? null,
    nowIso(),
  );
  return result;
}

export function getOrComputeReadiness(date = localDateString()): { row: ReadinessRow; parsed: { drivers: Array<{ key: string; label: string; direction: 'positive' | 'negative' | 'neutral'; detail: string }>; components: Record<string, number | null>; flags: string[] } } {
  let row = get<ReadinessRow>('SELECT * FROM readiness_daily WHERE date = ?', date);
  if (!row) {
    computeAndStoreReadiness(date);
    row = get<ReadinessRow>('SELECT * FROM readiness_daily WHERE date = ?', date)!;
  }
  let drivers: Array<{ key: string; label: string; direction: 'positive' | 'negative' | 'neutral'; detail: string }> = [];
  let components: Record<string, number | null> = {};
  let flags: string[] = [];
  try { drivers = JSON.parse(row.drivers_json ?? '[]'); } catch { /* ignore */ }
  try { components = JSON.parse(row.components_json ?? '{}'); } catch { /* ignore */ }
  try { flags = JSON.parse(row.flags_json ?? '[]'); } catch { /* ignore */ }
  return { row, parsed: { drivers, components, flags } };
}

export function setReadinessOverride(date: string, override: 'green' | 'amber' | 'red' | null): ReadinessResult {
  const history = getWellnessHistory(date);
  const checkin = toCoreCheckin(getCheckinRow(date));
  const result = computeReadiness({ date, history, checkin, override: override ?? undefined });
  run(
    `INSERT INTO readiness_daily (date, score, status, confidence, action_ceiling, drivers_json, components_json, flags_json, summary, override, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET score=excluded.score, status=excluded.status, confidence=excluded.confidence, action_ceiling=excluded.action_ceiling,
       drivers_json=excluded.drivers_json, components_json=excluded.components_json, flags_json=excluded.flags_json, summary=excluded.summary,
       override=excluded.override, updated_at=excluded.updated_at`,
    date,
    result.score,
    result.status,
    result.confidence,
    result.actionCeiling,
    JSON.stringify(result.drivers),
    JSON.stringify(result.components),
    JSON.stringify(result.flags),
    result.summary,
    override,
    nowIso(),
  );
  audit('readiness.override', { date, override }, 'readiness', date);
  return result;
}

/** Pick an easier endurance/recovery template for the same sport family. */
function pickEasierTemplate(family: string, currentStimulus: string | null): string | null {
  const templates = listTemplates(family as Parameters<typeof listTemplates>[0]);
  if (!templates.length) return null;
  if (currentStimulus === 'recovery') return templates.find((t) => t.primaryStimulus === 'endurance' || t.primaryStimulus === 'long')?.id ?? templates[0].id;
  return (
    templates.find((t) => t.primaryStimulus === 'endurance')?.id ??
    templates.find((t) => t.primaryStimulus === 'recovery')?.id ??
    templates[0].id
  );
}

/**
 * Explicit athlete-approved readiness adaptation for today's session.
 * - ease: replace key/intense work with an easier endurance/recovery session (shorter).
 * - rest: remove the session from Intervals.icu if published and mark skipped locally.
 * Every write happens only because the athlete pressed the button.
 */
export async function applyReadinessAdaptation(workoutId: number, action: 'keep' | 'ease' | 'rest'): Promise<boolean> {
  const row = get<PlannedWorkoutRow>('SELECT * FROM planned_workouts WHERE id = ?', workoutId);
  if (!row) return false;
  if (row.locked) return false;
  if (action === 'keep') {
    audit('adaptation.kept', { workoutId, date: row.date }, 'planned_workout', workoutId);
    return true;
  }

  if (action === 'rest') {
    const { removePublishedWorkout } = await import('./plan-service');
    if (row.status === 'published') {
      const res = await removePublishedWorkout(row);
      if (!res.ok) return false;
      run("UPDATE planned_workouts SET status = 'skipped', icu_event_id = NULL, weather_note = ?, updated_at = ? WHERE id = ?", 'Readiness adaptation: rest day (approved by athlete)', nowIso(), workoutId);
    } else {
      run("UPDATE planned_workouts SET status = 'skipped', weather_note = ?, updated_at = ? WHERE id = ?", 'Readiness adaptation: rest day (approved by athlete)', nowIso(), workoutId);
    }
    audit('adaptation.rest', { workoutId, date: row.date, wasPublished: row.status === 'published' }, 'planned_workout', workoutId);
    return true;
  }

  // ease
  const family = row.family ?? 'cycling';
  const templateId = pickEasierTemplate(family, row.primary_stimulus);
  if (!templateId) return false;
  const baseMin = row.duration_min ?? 60;
  const easedMin = Math.max(25, Math.round((baseMin * 0.75) / 5) * 5);
  const rendered = renderWorkout({ templateId, durationMinutes: easedMin, indoor: Boolean(row.indoor) });
  const now = nowIso();
  const next: PlannedWorkoutRow = {
    ...row,
    template_id: templateId,
    variant_minutes: rendered.durationMin,
    duration_min: rendered.durationMin,
    title: rendered.title,
    purpose: rendered.purpose,
    cues_json: JSON.stringify(rendered.cues),
    why: rendered.why,
    success_criterion: rendered.successCriterion,
    description: rendered.description,
    steps_json: JSON.stringify(rendered.steps),
    expected_load: rendered.expectedLoad,
    primary_stimulus: rendered.primaryStimulus,
    key_session: 0,
    weather_note: 'Readiness adaptation: eased to an easier session (approved by athlete)',
    updated_at: now,
  };
  updateDraftContent(workoutId, next);
  if (row.status === 'published') {
    const { pushUpdatedWorkout } = await import('./plan-service');
    const res = await pushUpdatedWorkout(next);
    if (!res.ok) {
      // Roll back local content if the ICU update failed.
      updateDraftContent(workoutId, row);
      return false;
    }
    if (res.eventId && res.eventId !== row.icu_event_id) {
      run('UPDATE planned_workouts SET icu_event_id = ? WHERE id = ?', res.eventId, workoutId);
    }
  }
  audit('adaptation.eased', { workoutId, date: row.date, from: row.template_id, to: templateId, durationMin: rendered.durationMin }, 'planned_workout', workoutId);
  return true;
}

export function getFixedTodayCount(date = localDateString()): number {
  return getFixedOccurrences(date, date).length;
}
