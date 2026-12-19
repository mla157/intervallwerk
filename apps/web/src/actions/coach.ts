'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { audit, deleteState, localDateString, nowIso, run, setState } from '@/lib/db';
import { connectIntervals, disconnectIntervals, syncAllData, createIcuGoal, updateIcuGoal, deleteIcuGoal } from '@/lib/intervals-service';
import { saveAiConnection, testAiConnection } from '@/lib/ai-service';
import { getSettings, saveSettings, type AppSettings } from '@/lib/settings';
import { generatePlanDraft, publishWorkouts, publishAllDrafts, unpublishWorkout, toggleLockWorkout, deletePlannedWorkout, defaultPlanStart, fitWorkoutToDuration } from '@/lib/plan-service';
import { computeAndStoreReadiness, applyReadinessAdaptation, setReadinessOverride } from '@/lib/readiness-service';
import { saveManualWeather, refreshWeatherProposals, applyWeatherAdjustment, dismissWeatherAdjustment } from '@/lib/weather-service';
import type { AiProvider } from '@intervallwerk/integrations';

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === 'string' ? v.trim() : '';
}
function num(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function ints(fd: FormData, key: string): number[] {
  return fd.getAll(key).map((v) => Number(v)).filter((n) => Number.isFinite(n));
}
function refreshAll() {
  for (const p of ['/', '/plan', '/goals', '/history', '/coach', '/settings', '/onboarding', '/audit']) revalidatePath(p);
}

/* ---------------- Connections & AI ---------------- */

export async function connectIntervalsAction(fd: FormData): Promise<void> {
  const key = str(fd, 'api_key');
  const redirectTo = str(fd, 'redirect_to') || '/settings';
  const result = await connectIntervals(key);
  if (!result.ok) {
    setState('flash_error', result.error ?? 'Could not connect to Intervals.icu');
    redirect(`${redirectTo}?connect=failed`);
  }
  deleteState('flash_error');
  refreshAll();
  if (redirectTo === '/onboarding') redirect('/onboarding?connect=ok');
  redirect(`${redirectTo}?connect=ok`);
}

export async function syncNowAction(): Promise<void> {
  const result = await syncAllData();
  setState('last_sync_summary', JSON.stringify(result));
  refreshAll();
}

export async function disconnectIntervalsAction(): Promise<void> {
  disconnectIntervals();
  refreshAll();
}

export async function saveAiAction(fd: FormData): Promise<void> {
  const provider = str(fd, 'provider') as AiProvider;
  const base_url = str(fd, 'base_url');
  const model = str(fd, 'model') || 'deepseek-v4.1-flash';
  const api_key = str(fd, 'api_key');
  saveAiConnection({ provider, base_url, model, api_key });
  await testAiConnection();
  refreshAll();
}

export async function testAiAction(): Promise<void> {
  await testAiConnection();
  refreshAll();
}

/* ---------------- Goals, fixed sessions, availability, settings ---------------- */

export async function saveGoalAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  const kind = str(fd, 'kind') || 'event';
  const title = str(fd, 'title');
  const sport = str(fd, 'sport') || 'Ride';
  const date = str(fd, 'date');
  const priorityRaw = str(fd, 'priority') || 'A';
  const priority = (['A', 'B', 'C'].includes(priorityRaw) ? priorityRaw : 'A') as 'A' | 'B' | 'C';
  const metric = str(fd, 'metric') || null;
  const target = num(fd, 'target');
  const notes = str(fd, 'notes') || null;

  // Event/race goals live in Intervals.icu: RACE_A / RACE_B / RACE_C calendar events.
  if (kind === 'event') {
    const icuEventId = num(fd, 'icu_event_id');
    const res = icuEventId ? await updateIcuGoal(icuEventId, { title, date, priority, sport, notes: notes ?? '' }) : await createIcuGoal({ title, date, priority, sport, notes: notes ?? '' });
    if (!res.ok) {
      setState('goal_error', res.error);
    } else {
      deleteState('goal_error');
      deleteState('goal_editing');
    }
    refreshAll();
    return;
  }

  if (!title) {
    setState('goal_error', 'Goal title is required.');
    refreshAll();
    return;
  }
  deleteState('goal_error');
  if (id) {
    run('UPDATE goals SET kind=?, title=?, sport=?, date=?, priority=NULL, metric=?, target=?, notes=? WHERE id=? AND kind != ?', kind, title, sport || null, date || null, metric, target, notes, id, 'event');
    audit('goal.updated', { id, title, kind, date }, 'goal', id);
  } else {
    const res = run('INSERT INTO goals (kind, title, sport, date, priority, metric, target, notes, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)', kind, title, sport || null, date || null, metric, target, notes, nowIso());
    audit('goal.created', { id: res.lastInsertRowid, title, kind, date, localOnly: true }, 'goal', res.lastInsertRowid);
  }
  refreshAll();
}

export async function deleteIcuGoalAction(fd: FormData): Promise<void> {
  const eventId = num(fd, 'event_id');
  if (!eventId) return;
  const res = await deleteIcuGoal(eventId);
  if (!res.ok) setState('goal_error', res.error ?? 'Could not remove event goal from Intervals.icu');
  else deleteState('goal_error');
  refreshAll();
}

export async function deleteGoalAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  run('DELETE FROM goals WHERE id = ?', id);
  audit('goal.deleted', { id }, 'goal', id);
  refreshAll();
}

export async function saveFixedSessionAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  const title = str(fd, 'title');
  const sport = str(fd, 'sport') || 'Ride';
  if (!title) return;
  const schedule = str(fd, 'schedule') || 'weekly';
  const weekday = schedule === 'weekly' ? num(fd, 'weekday') : null;
  const date = schedule === 'once' ? str(fd, 'date') || null : null;
  const start_time = str(fd, 'start_time') || null;
  const duration_min = num(fd, 'duration_min') ?? 60;
  const intensity = str(fd, 'intensity') || 'moderate';
  const notes = str(fd, 'notes') || null;
  if (id) {
    run('UPDATE fixed_sessions SET title=?, sport=?, weekday=?, date=?, start_time=?, duration_min=?, intensity=?, notes=? WHERE id=?', title, sport, weekday, date, start_time, duration_min, intensity, notes, id);
    audit('fixed_session.updated', { id, title }, 'fixed_session', id);
  } else {
    const res = run('INSERT INTO fixed_sessions (title, sport, weekday, date, start_time, duration_min, intensity, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', title, sport, weekday, date, start_time, duration_min, intensity, notes, nowIso());
    audit('fixed_session.created', { id: res.lastInsertRowid, title, weekday, date }, 'fixed_session', res.lastInsertRowid);
  }
  refreshAll();
}

export async function deleteFixedSessionAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  run('DELETE FROM fixed_sessions WHERE id = ?', id);
  audit('fixed_session.deleted', { id }, 'fixed_session', id);
  refreshAll();
}

export async function saveAvailabilityAction(fd: FormData): Promise<void> {
  for (let d = 0; d < 7; d += 1) {
    const available = fd.get(`available_${d}`) === 'on' ? 1 : 0;
    const maxMinutes = Math.max(0, Math.min(600, num(fd, `max_minutes_${d}`) ?? 0));
    const preferred = str(fd, `preferred_time_${d}`) || null;
    run(
      `INSERT INTO availability (weekday, available, max_minutes, preferred_time) VALUES (?, ?, ?, ?)
       ON CONFLICT(weekday) DO UPDATE SET available = excluded.available, max_minutes = excluded.max_minutes, preferred_time = excluded.preferred_time`,
      d,
      available,
      maxMinutes,
      preferred,
    );
  }
  audit('availability.updated');
  refreshAll();
}

export async function savePreferencesAction(fd: FormData): Promise<void> {
  const enabled = fd.getAll('enabled_sports').map(String).filter(Boolean);
  const primary = str(fd, 'primary_sport') || 'Ride';
  const patch: Partial<AppSettings> = {
    primarySport: primary,
    enabledSports: enabled.length ? enabled : [primary],
    restDay: str(fd, 'rest_day') === '' ? null : num(fd, 'rest_day'),
    maxHardDays: num(fd, 'max_hard_days') ?? 2,
    rampRate: num(fd, 'ramp_rate') ?? 4,
    indoorAccess: fd.get('indoor_access') === 'on',
    horizonWeeks: num(fd, 'horizon_weeks') ?? 2,
    planDay: num(fd, 'plan_day') ?? 6,
  };
  saveSettings(patch);
  audit('settings.updated', { primarySport: primary, enabledSports: patch.enabledSports, horizonWeeks: patch.horizonWeeks });
  refreshAll();
}

export async function saveWeatherSettingsAction(fd: FormData): Promise<void> {
  saveSettings({
    weatherEnabled: fd.get('weather_enabled') === 'on',
    weatherForecastLocationId: num(fd, 'weather_location_id'),
    weatherSensitivity: (str(fd, 'weather_sensitivity') || 'standard') as AppSettings['weatherSensitivity'],
    defaultStartTime: str(fd, 'default_start_time') || '08:00',
    unitTemp: str(fd, 'unit_temp') === 'F' ? 'F' : 'C',
  });
  audit('weather.settings_updated');
  refreshAll();
}

/* ---------------- Plan ---------------- */

export async function generatePlanAction(fd: FormData): Promise<void> {
  const weeks = num(fd, 'weeks') ?? getSettings().horizonWeeks;
  const startDate = str(fd, 'start_date') || defaultPlanStart();
  try {
    const result = generatePlanDraft({ weeks, startDate });
    deleteState('plan_error');
    audit('plan.generated', { weeks: result.weeks, sessions: result.sessions, startDate, alerts: result.alerts });
  } catch (err) {
    setState('plan_error', err instanceof Error ? err.message : 'Could not generate plan');
  }
  refreshAll();
  redirect('/plan?generated=1');
}

export async function publishSelectedAction(fd: FormData): Promise<void> {
  const ids = ints(fd, 'workout_ids');
  if (!ids.length) return;
  const result = await publishWorkouts(ids);
  setState('last_publish_result', JSON.stringify(result));
  refreshAll();
}

export async function publishAllDraftsAction(): Promise<void> {
  const result = await publishAllDrafts();
  setState('last_publish_result', JSON.stringify(result));
  refreshAll();
}

export async function publishOneAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  const result = await publishWorkouts([id]);
  setState('last_publish_result', JSON.stringify(result));
  refreshAll();
}

export async function unpublishWorkoutAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  await unpublishWorkout(id);
  refreshAll();
}

export async function fitWorkoutTimeAction(fd: FormData): Promise<void> {
  const id = num(fd, 'workout_id');
  const minutes = num(fd, 'minutes');
  if (!id || !minutes) return;
  const res = await fitWorkoutToDuration(id, minutes);
  if (!res.ok) setState('flash_error', res.error ?? 'Could not resize workout');
  else deleteState('flash_error');
  refreshAll();
}

export async function toggleLockWorkoutAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  toggleLockWorkout(id);
  refreshAll();
}

export async function deletePlannedWorkoutAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  deletePlannedWorkout(id);
  refreshAll();
}

/* ---------------- Readiness, check-in, adaptation ---------------- */

export async function saveCheckinAction(fd: FormData): Promise<void> {
  const date = str(fd, 'date') || localDateString();
  const sleep = num(fd, 'sleep_quality');
  const energy = num(fd, 'energy');
  const soreness = num(fd, 'soreness');
  const stress = num(fd, 'stress');
  const illness = fd.get('illness') === 'on' || fd.get('illness') === '1' ? 1 : 0;
  const pain = fd.get('pain') === 'on' || fd.get('pain') === '1' ? 1 : 0;
  const pain_area = str(fd, 'pain_area') || null;
  const comments = str(fd, 'comments') || null;
  run(
    `INSERT INTO checkins (date, sleep_quality, energy, soreness, stress, illness, pain, pain_area, comments, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET sleep_quality=excluded.sleep_quality, energy=excluded.energy, soreness=excluded.soreness,
       stress=excluded.stress, illness=excluded.illness, pain=excluded.pain, pain_area=excluded.pain_area, comments=excluded.comments, updated_at=excluded.updated_at`,
    date, sleep, energy, soreness, stress, illness, pain, pain_area, comments, nowIso(),
  );
  audit('checkin.saved', { date, illness, pain });
  computeAndStoreReadiness(date);
  refreshAll();
}

export async function recomputeReadinessAction(): Promise<void> {
  computeAndStoreReadiness(localDateString());
  refreshAll();
}

export async function overrideReadinessAction(fd: FormData): Promise<void> {
  const date = str(fd, 'date') || localDateString();
  const override = str(fd, 'override');
  const next = override === 'green' || override === 'amber' || override === 'red' ? override : null;
  setReadinessOverride(date, next);
  refreshAll();
}

export async function adaptationAction(fd: FormData): Promise<void> {
  const id = num(fd, 'workout_id');
  const action = str(fd, 'adapt_action');
  if (!id || !['keep', 'ease', 'rest'].includes(action)) return;
  await applyReadinessAdaptation(id, action as 'keep' | 'ease' | 'rest');
  refreshAll();
}

/* ---------------- Weather ---------------- */

export async function saveManualWeatherAction(fd: FormData): Promise<void> {
  const date = str(fd, 'date') || localDateString();
  const tags = fd.getAll('weather_tags').map(String).filter(Boolean);
  saveManualWeather(date, tags);
  await refreshWeatherProposals({ fetchForecast: false });
  refreshAll();
}

export async function clearManualWeatherAction(fd: FormData): Promise<void> {
  const date = str(fd, 'date') || localDateString();
  saveManualWeather(date, []);
  await refreshWeatherProposals({ fetchForecast: false });
  refreshAll();
}

export async function refreshWeatherAction(): Promise<void> {
  await refreshWeatherProposals();
  refreshAll();
}

export async function applyWeatherAction(fd: FormData): Promise<void> {
  const id = num(fd, 'workout_id');
  if (!id) return;
  await applyWeatherAdjustment(id);
  refreshAll();
}

export async function dismissWeatherAction(fd: FormData): Promise<void> {
  const id = num(fd, 'workout_id');
  if (!id) return;
  dismissWeatherAdjustment(id);
  refreshAll();
}

/* ---------------- Feedback ---------------- */

export async function saveFeedbackAction(fd: FormData): Promise<void> {
  const activity_id = str(fd, 'activity_id') || null;
  const planned_workout_id = num(fd, 'planned_workout_id');
  const completion = str(fd, 'completion') || 'full';
  const rpe = num(fd, 'rpe');
  const feel = str(fd, 'feel') || 'ok';
  const pain = fd.get('pain') === 'on' || fd.get('pain') === '1' ? 1 : 0;
  const pain_area = str(fd, 'pain_area') || null;
  const note = str(fd, 'note') || null;
  // Replace latest feedback for the same activity/planned workout to keep one active record.
  if (activity_id) run('DELETE FROM post_workout_feedback WHERE activity_id = ?', activity_id);
  else if (planned_workout_id) run('DELETE FROM post_workout_feedback WHERE planned_workout_id = ? AND activity_id IS NULL', planned_workout_id);
  run(
    'INSERT INTO post_workout_feedback (activity_id, planned_workout_id, completion, rpe, feel, pain, pain_area, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    activity_id, planned_workout_id, completion, rpe, feel, pain, pain_area, note, nowIso(),
  );
  audit('feedback.saved', { activityId: activity_id, plannedWorkoutId: planned_workout_id, completion, rpe, feel, pain });
  // Pain feedback should surface immediately in today's readiness/adaptation ceiling.
  computeAndStoreReadiness(localDateString());
  refreshAll();
}

export async function clearFeedbackAction(fd: FormData): Promise<void> {
  const id = num(fd, 'id');
  if (!id) return;
  run('DELETE FROM post_workout_feedback WHERE id = ?', id);
  computeAndStoreReadiness(localDateString());
  refreshAll();
}

/* ---------------- Daily job runner ---------------- */

export async function runDailyCheckAction(): Promise<void> {
  const today = localDateString();
  computeAndStoreReadiness(today);
  if (getSettings().weatherEnabled) await refreshWeatherProposals();
  refreshAll();
}
