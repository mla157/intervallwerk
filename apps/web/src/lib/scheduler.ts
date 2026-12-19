import { getState, localDateString, setState, weekdayMon0, get } from './db';
import { getSettings } from './settings';
import { isIntervalsConnected, syncAllData } from './intervals-service';
import { computeAndStoreReadiness } from './readiness-service';
import { generatePlanDraft, getActivePlanWindow } from './plan-service';
import { refreshWeatherProposals } from './weather-service';
import { audit } from './db';

type SchedulerGlobal = typeof globalThis & { __coachSchedulerStarted?: boolean };

const TICK_MS = 15 * 60 * 1000;

export async function runScheduledTick(force = false): Promise<{ synced: boolean; readiness: boolean; weather: boolean; planDrafted: boolean; errors: string[] }> {
  const result = { synced: false, readiness: false, weather: false, planDrafted: false, errors: [] as string[] };
  if (!isIntervalsConnected()) return result;
  const today = localDateString();
  try {
    const lastSync = get<{ last_sync_at: string | null }>('SELECT last_sync_at FROM intervals_connection WHERE id = 1')?.last_sync_at;
    const lastSyncMs = lastSync ? new Date(lastSync).getTime() : 0;
    if (force || Date.now() - lastSyncMs > 45 * 60 * 1000) {
      const sync = await syncAllData();
      if (sync.ok) result.synced = true;
      else result.errors.push(sync.error ?? 'sync failed');
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'sync failed');
  }
  try {
    // Recompute readiness daily (or when called from daily job).
    const lastReadiness = getState('scheduler_readiness_date');
    if (force || lastReadiness !== today) {
      computeAndStoreReadiness(today);
      setState('scheduler_readiness_date', today);
      result.readiness = true;
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'readiness failed');
  }
  try {
    const settings = getSettings();
    if (settings.weatherEnabled) {
      const lastWeather = getState('scheduler_weather_at');
      const lastWeatherMs = lastWeather ? new Date(lastWeather).getTime() : 0;
      if (force || Date.now() - lastWeatherMs > 3 * 60 * 60 * 1000) {
        await refreshWeatherProposals({ fetchForecast: true });
        setState('scheduler_weather_at', new Date().toISOString());
        result.weather = true;
      }
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'weather refresh failed');
  }
  try {
    // Weekly draft on the configured plan day after 18:00 local, at most once per day. Never publishes.
    const settings = getSettings();
    const now = new Date();
    const isPlanDay = weekdayMon0(today) === settings.planDay && now.getHours() >= 18;
    const lastWeekly = getState('scheduler_weekly_draft_date');
    if (isPlanDay && lastWeekly !== today) {
      const active = getActivePlanWindow();
      // Only draft if the active window doesn't already extend well past today (avoid replacing a fresh hand-generated 16-week plan).
      const windowEnd = active ? new Date(active.start_date + 'T00:00:00Z').getTime() + active.weeks * 7 * 86_400_000 : 0;
      const horizonEnd = new Date(today + 'T00:00:00Z').getTime() + settings.horizonWeeks * 7 * 86_400_000;
      if (!active || windowEnd < horizonEnd - 2 * 86_400_000) {
        const res = generatePlanDraft({ weeks: settings.horizonWeeks, startDate: today });
        audit('plan.weekly_auto_draft', { weeks: res.weeks, sessions: res.sessions, source: 'scheduler' });
      }
      setState('scheduler_weekly_draft_date', today);
      result.planDrafted = true;
    }
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : 'weekly draft failed');
  }
  return result;
}

export function startScheduler(): void {
  const g = globalThis as SchedulerGlobal;
  if (g.__coachSchedulerStarted) return;
  if (process.env.ENABLE_SCHEDULER === 'false') return;
  g.__coachSchedulerStarted = true;
  const run = () => {
    runScheduledTick().catch((err) => console.error('[scheduler]', err instanceof Error ? err.message : err));
  };
  const first = setTimeout(run, 20_000);
  first.unref?.();
  const timer = setInterval(run, TICK_MS);
  timer.unref?.();
}
