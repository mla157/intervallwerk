/**
 * Developer demo seeder — loads synthetic athlete data, a 4-week draft plan, a readiness snapshot
 * and a heat-wave forecast so every screen can be explored without real Intervals.icu credentials.
 *
 * Usage (from repo root):
 *   npx tsx scripts/seed-demo.ts
 *   npm run dev
 * Login password: demo-password-123
 *
 * Never run this against a database with real athlete data: it clears user tables.
 */
import path from 'node:path';

if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = path.resolve(process.cwd(), 'apps/web/.data');
}
process.env.ENABLE_SCHEDULER = 'false';

async function main() {
const db = await import('../apps/web/src/lib/db');
const cryptoLib = await import('../apps/web/src/lib/crypto');
const settingsLib = await import('../apps/web/src/lib/settings');
const planSvc = await import('../apps/web/src/lib/plan-service');
const readinessSvc = await import('../apps/web/src/lib/readiness-service');
const weatherSvc = await import('../apps/web/src/lib/weather-service');

const { all, run, setState, localDateString, addDays, nowIso, audit } = db;
const today = localDateString();

// 1) Clear user data and admin account
const tables = [
  'chat_messages', 'proposals', 'audit_log', 'post_workout_feedback', 'manual_weather_overrides',
  'weather_adjustments', 'weather_snapshots', 'planned_workouts', 'plan_windows', 'checkins',
  'readiness_daily', 'icu_events', 'wellness_daily', 'activities', 'sport_settings', 'fixed_sessions',
  'availability', 'goals', 'ai_connections', 'intervals_connection', 'settings',
];
for (const t of tables) {
  run(`DELETE FROM ${t}`);
  run('DELETE FROM sqlite_sequence WHERE name = ?', t);
}
run("DELETE FROM app_state WHERE key NOT IN ('admin_password_hash')");
setState('admin_password_hash', cryptoLib.hashPassword('demo-password-123'));

// 2) Settings
const settings = settingsLib.saveSettings({
  horizonWeeks: 4,
  primarySport: 'Ride',
  enabledSports: ['Ride', 'Run', 'WeightTraining'],
  planDay: 6,
  restDay: 0,
  maxHardDays: 2,
  rampRate: 4,
  indoorAccess: true,
  weatherEnabled: true,
  weatherForecastLocationId: 1,
  weatherSensitivity: 'standard',
  defaultStartTime: '08:00',
  unitTemp: 'C',
});
audit('demo.seeded', { script: 'seed-demo' });

// 3) Connections
const now = nowIso();
run(
  `INSERT INTO intervals_connection (id, api_key_encrypted, athlete_id, athlete_name, status, last_sync_at, last_error, timezone, weight, resting_hr, fahrenheit, updated_at)
   VALUES (1, ?, 'i0', 'Alex Rider', 'connected', ?, NULL, 'Europe/Berlin', 74, 50, 0, ?)`,
  cryptoLib.encryptSecret('demo-not-a-real-key'),
  now,
  now,
);

// 4) Availability (Mon = rest day)
const availability = [
  [0, 0, 0], [1, 75, '18:00'], [2, 60, '07:00'], [3, 75, '18:00'], [4, 45, '07:00'], [5, 150, '09:00'], [6, 90, '09:30'],
] as const;
for (const [wd, mins, time] of availability) {
  run('INSERT INTO availability (weekday, available, max_minutes, preferred_time) VALUES (?, ?, ?, ?)', wd, mins > 0 ? 1 : 0, mins, time || null);
}

// 5) Goals: race/event goals live as Intervals.icu calendar events (RACE_A/B/C) and are read from there.
//    Performance/consistency goals are coach-only local rows.
run(
  'INSERT INTO icu_events (event_id, external_id, date, end_date, category, type, name, payload_json, synced_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)',
  8801, addDays(today, 74), addDays(today, 74), 'RACE_A', 'Ride', 'Spring Classic Gran Fondo',
  JSON.stringify({ id: 8801, category: 'RACE_A', start_date_local: `${addDays(today, 74)}T00:00:00`, type: 'Ride', name: 'Spring Classic Gran Fondo', description: 'Rolling 140 km sportive with two long climbs.' }),
  now,
);
run(
  'INSERT INTO icu_events (event_id, external_id, date, end_date, category, type, name, payload_json, synced_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)',
  8802, addDays(today, 24), addDays(today, 24), 'RACE_B', 'Ride', 'Club 10-mile time trial',
  JSON.stringify({ id: 8802, category: 'RACE_B', start_date_local: `${addDays(today, 24)}T00:00:00`, type: 'Ride', name: 'Club 10-mile time trial', description: 'Tune-up effort — practise pacing.' }),
  now,
);
run(
  'INSERT INTO goals (kind, title, sport, date, priority, metric, target, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  'performance', 'Raise FTP to 280 W', 'Ride', addDays(today, 80), 'A', 'FTP', 280, 'Coach-only performance target.', now,
);

// 6) Fixed sessions
run(
  'INSERT INTO fixed_sessions (title, sport, weekday, date, start_time, duration_min, intensity, notes, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)',
  'Saturday group ride', 'Ride', 5, '09:00', 120, 'hard', 'Fast chaingang — counts as a hard day.', now,
);
run(
  'INSERT INTO fixed_sessions (title, sport, weekday, date, start_time, duration_min, intensity, notes, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)',
  'Thursday commute', 'Ride', 3, '07:30', 45, 'moderate', 'Two 20-minute tempo efforts on the way in.', now,
);

// 7) Sport settings
run(
  `INSERT INTO sport_settings (id, types_json, ftp, indoor_ftp, lthr, max_hr, threshold_pace, pace_units, payload_json, updated_at)
   VALUES (1, ?, 262, 252, 168, 188, NULL, NULL, ?, ?)`,
  JSON.stringify(['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide']),
  JSON.stringify({ id: 1, types: ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide'], ftp: 262, indoor_ftp: 252, lthr: 168, max_hr: 188, power_zones: [0, 55, 75, 88, 95, 105, 120, 150, 999] }),
  now,
);
run(
  `INSERT INTO sport_settings (id, types_json, ftp, indoor_ftp, lthr, max_hr, threshold_pace, pace_units, payload_json, updated_at)
   VALUES (2, ?, NULL, NULL, 170, 188, 3.65, 'MINS_KM', ?, ?)`,
  JSON.stringify(['Run', 'TrailRun', 'VirtualRun']),
  JSON.stringify({ id: 2, types: ['Run', 'TrailRun', 'VirtualRun'], lthr: 170, max_hr: 188, threshold_pace: 3.65, pace_units: 'MINS_KM' }),
  now,
);
run(
  `INSERT INTO sport_settings (id, types_json, ftp, indoor_ftp, lthr, max_hr, threshold_pace, pace_units, payload_json, updated_at)
   VALUES (3, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?)`,
  JSON.stringify(['WeightTraining']),
  JSON.stringify({ id: 3, types: ['WeightTraining'] }),
  now,
);

// 8) Synthetic wellness history (120 days)
function prng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = prng(42);
const days = 120;
for (let i = 0; i < days; i += 1) {
  const date = addDays(today, i - (days - 1));
  const progress = Math.min(1, i / 90);
  const ctl = 40 + progress * 17 + Math.sin(i / 9) * 0.8;
  const atl = ctl + (i > days - 8 ? 8 : Math.sin(i / 3) * 2.5);
  const isToday = i === days - 1;
  const hrv = Math.round(64 + Math.sin(i / 4) * 4 + (rand() - 0.5) * 4 - (isToday ? 10 : i > days - 4 ? 5 : 0));
  const rhr = Math.round(51 + (rand() - 0.5) * 2 + (isToday ? 4 : i > days - 3 ? 2 : 0));
  const sleepSecs = Math.round((isToday ? 5.9 : 7.6 - (i > days - 3 ? 0.8 : 0) + (rand() - 0.5) * 0.7) * 3600);
  const sleepScore = Math.round((isToday ? 58 : 82 - (i > days - 3 ? 10 : 0) + (rand() - 0.5) * 10));
  const w = {
    id: date,
    ctl: Number(ctl.toFixed(1)),
    atl: Number(atl.toFixed(1)),
    rampRate: i > 4 ? Number(((ctl - (40 + Math.min(1, (i - 7) / 90) * 17)) / 1).toFixed(2)) : 3.2,
    restingHR: rhr,
    hrv,
    hrvSDNN: Math.round(hrv * 0.82),
    sleepSecs,
    sleepScore,
    sleepQuality: isToday ? 3 : 2,
    avgSleepingHR: rhr - 2,
    soreness: isToday ? 2 : 1,
    fatigue: isToday ? 3 : 2,
    stress: isToday ? 3 : 2,
    mood: isToday ? 3 : 2,
    motivation: isToday ? 2 : 2,
    injury: 1,
    weight: 74 + Math.sin(i / 20) * 0.5,
    readiness: isToday ? 48 : 78,
    ctlLoad: 55,
    atlLoad: 62,
    sportInfo: [{ type: 'Ride', eftp: Math.round(248 + progress * 14) }],
    locked: false,
  };
  run('INSERT INTO wellness_daily (date, raw_json, synced_at) VALUES (?, ?, ?)', date, JSON.stringify(w), now);
}

// 9) A few recent activities (not yet matched to the new plan)
const activities = [
  { id: 'demo-a1', offset: -1, type: 'Ride', name: 'Threshold 3x10 — indoor', min: 68, load: 84, power: 224, hr: 154 },
  { id: 'demo-a2', offset: -2, type: 'Run', name: 'Easy aerobic run', min: 42, load: 38, hr: 141 },
  { id: 'demo-a3', offset: -3, type: 'Ride', name: 'Endurance ride — Rhine loop', min: 128, load: 112, power: 188, hr: 135 },
  { id: 'demo-a4', offset: -5, type: 'Ride', name: 'VO2max 5x4 — indoor', min: 62, load: 92, power: 241, hr: 161 },
  { id: 'demo-a5', offset: -6, type: 'WeightTraining', name: 'Cycling strength A', min: 45, load: 22 },
];
for (const a of activities) {
  const d = addDays(today, a.offset);
  const raw = {
    id: a.id, start_date_local: `${d}T07:30:00`, type: a.type, name: a.name, moving_time: a.min * 60,
    icu_training_load: a.load, icu_intensity: a.type === 'Ride' ? 0.82 : undefined,
    icu_average_watts: a.power, average_heartrate: a.hr, source: 'demo',
  };
  run(
    'INSERT INTO activities (id, date, start_time, sport, name, duration_sec, load, raw_json, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    a.id, d, '07:30', a.type, a.name, a.min * 60, a.load, JSON.stringify(raw), now,
  );
}

// 10) Forecast: warm days with a heat spike today and on day +2
const times = ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'];
const baseTemps = [21, 28, 31, 30, 26, 22];
const slots: Array<Record<string, unknown>> = [];
for (let d = 0; d <= 6; d += 1) {
  const date = addDays(today, d);
  times.forEach((time, idx) => {
    const heatWave = d === 0 || d === 2;
    const tempC = heatWave ? [22, 29, 34, 36, 33, 27][idx] : baseTemps[idx] - (d === 5 ? 4 : 0) + (d === 3 ? 1 : 0);
    const feelsLikeC = heatWave ? tempC + (idx >= 1 && idx <= 4 ? 3 : 1) : tempC + (idx >= 1 && idx <= 3 ? 1 : 0);
    slots.push({
      date, time, tempC, feelsLikeC,
      humidityPct: heatWave ? 58 : 48,
      windKmh: d === 4 ? 28 : 9 + idx * 2,
      gustKmh: d === 4 ? 44 : 18 + idx * 2,
      rainMm: d === 6 && idx >= 2 ? 4.5 : 0,
      precipProbabilityPct: d === 6 && idx >= 2 ? 75 : 10,
      snow: false,
      storm: false,
      condition: d === 6 && idx >= 2 ? 'light rain' : heatWave ? 'sunny and hot' : 'partly cloudy',
      precision: 'hourly',
    });
  });
}
const forecastState = {
  fetchedAt: now,
  locations: [{ id: 1, provider: 'OPENWEATHER', label: 'Zurich', location: 'Zurich,CH', lat: 47.3769, lon: 8.5417, enabled: true, error: null, slots }],
  warnings: [],
};
setState('weather_forecast_latest', JSON.stringify(forecastState));
setState('weather_config', JSON.stringify([{ id: 1, provider: 'OPENWEATHER', label: 'Zurich', location: 'Zurich,CH', lat: 47.3769, lon: 8.5417, enabled: true }]));
run('INSERT INTO weather_snapshots (fetched_at, payload_json) VALUES (?, ?)', now, JSON.stringify(forecastState));
setState('last_sync_summary', JSON.stringify({ ok: true, activities: 5, wellness: days, events: 2, weatherLocations: 1, weatherSlots: slots.length, matched: 0, warnings: [] }));

// 11) Readiness + plan + weather proposals
const readiness = readinessSvc.computeAndStoreReadiness(today);
let planInfo = 'not generated';
try {
  const plan = planSvc.generatePlanDraft({ weeks: settings.horizonWeeks, startDate: today });
  planInfo = `${plan.sessions} draft sessions, ${plan.weeks} weeks from ${plan.startDate}`;
  await weatherSvc.refreshWeatherProposals({ fetchForecast: false });
} catch (err) {
  planInfo = `plan generation failed: ${err instanceof Error ? err.message : String(err)}`;
}

// 12) Seed a short chat welcome message
run("INSERT INTO chat_messages (role, content, meta_json, created_at) VALUES ('assistant', ?, ?, ?)",
  `Demo workspace ready. I am your deterministic coach snapshot plus optional AI. Today's readiness is ${readiness.score ?? '—'} (${readiness.status}). Ask me about today's plan, or try “move 3 to ${addDays(today, 3)}”. Plan edits always wait for your approval.`,
  JSON.stringify({ source: 'demo-seed' }), now);

const planned = all<{ n: number }>('SELECT COUNT(*) AS n FROM planned_workouts')[0]?.n ?? 0;
const adj = all<{ n: number }>('SELECT COUNT(*) AS n FROM weather_adjustments')[0]?.n ?? 0;
console.log(`Demo data seeded in ${process.env.DATA_DIR}`);
console.log(`Today: ${today} | readiness: ${readiness.score} (${readiness.status}, ${readiness.confidence})`);
console.log(`Plan: ${planInfo}; planned_workouts=${planned}; weather_adjustments=${adj}`);
console.log('Login password: demo-password-123');
void settings;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
