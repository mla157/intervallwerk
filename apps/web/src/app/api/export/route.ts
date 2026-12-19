import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { all, localDateString, nowIso } from '@/lib/db';
import { verifySessionToken } from '@/lib/crypto';
import { SESSION_COOKIE } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = await cookies();
  if (!verifySessionToken(store.get(SESSION_COOKIE)?.value)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const exportData = {
    exportedAt: nowIso(),
    app: 'intervals-ai-coach',
    version: '0.1.0',
    note: 'Secrets (API keys, password hash, session tokens) are excluded from this export.',
    settings: all('SELECT * FROM settings'),
    intervalsConnection: all('SELECT athlete_id, athlete_name, status, last_sync_at, timezone, weight, resting_hr, fahrenheit, updated_at FROM intervals_connection'),
    aiConnection: all('SELECT provider, base_url, model, status, last_tested_at, updated_at FROM ai_connections'),
    goals: all('SELECT * FROM goals ORDER BY id'),
    availability: all('SELECT * FROM availability ORDER BY weekday'),
    fixedSessions: all('SELECT * FROM fixed_sessions ORDER BY id'),
    sportSettings: all('SELECT id, types_json, ftp, indoor_ftp, lthr, max_hr, threshold_pace, pace_units, updated_at FROM sport_settings ORDER BY id'),
    activities: all('SELECT id, date, start_time, sport, name, duration_sec, load, planned_workout_id, weather_json, synced_at FROM activities ORDER BY date DESC'),
    wellnessDaily: all('SELECT date, raw_json, synced_at FROM wellness_daily ORDER BY date DESC'),
    planWindows: all('SELECT * FROM plan_windows ORDER BY id DESC'),
    plannedWorkouts: all('SELECT * FROM planned_workouts ORDER BY date, id'),
    weatherAdjustments: all('SELECT * FROM weather_adjustments ORDER BY id DESC'),
    manualWeatherOverrides: all('SELECT * FROM manual_weather_overrides'),
    postWorkoutFeedback: all('SELECT * FROM post_workout_feedback ORDER BY id DESC'),
    readinessDaily: all('SELECT * FROM readiness_daily ORDER BY date DESC'),
    checkins: all('SELECT * FROM checkins ORDER BY date DESC'),
    proposals: all('SELECT * FROM proposals ORDER BY id DESC'),
    chatMessages: all('SELECT * FROM chat_messages ORDER BY id'),
    auditLog: all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 2000'),
  };
  return new NextResponse(JSON.stringify(exportData, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="intervals-ai-coach-export-${localDateString()}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
