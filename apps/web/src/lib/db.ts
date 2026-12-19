import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

type GlobalWithDb = typeof globalThis & { __coachDb?: DatabaseSync };

export function dataDir(): string {
  const dir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intervals_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  api_key_encrypted TEXT,
  athlete_id TEXT,
  athlete_name TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected',
  last_sync_at TEXT,
  last_error TEXT,
  timezone TEXT,
  weight REAL,
  resting_hr INTEGER,
  fahrenheit INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS ai_connections (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL DEFAULT 'opencode-go',
  base_url TEXT,
  model TEXT NOT NULL DEFAULT 'deepseek-v4.1-flash',
  api_key_encrypted TEXT,
  status TEXT NOT NULL DEFAULT 'untested',
  last_tested_at TEXT,
  last_error TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  sport TEXT,
  date TEXT,
  priority TEXT,
  metric TEXT,
  target REAL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS availability (
  weekday INTEGER PRIMARY KEY,
  available INTEGER NOT NULL DEFAULT 1,
  max_minutes INTEGER NOT NULL DEFAULT 60,
  preferred_time TEXT
);

CREATE TABLE IF NOT EXISTS fixed_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  sport TEXT NOT NULL,
  weekday INTEGER,
  date TEXT,
  start_time TEXT,
  duration_min INTEGER NOT NULL,
  intensity TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sport_settings (
  id INTEGER PRIMARY KEY,
  types_json TEXT,
  ftp REAL,
  indoor_ftp REAL,
  lthr REAL,
  max_hr REAL,
  threshold_pace REAL,
  pace_units TEXT,
  payload_json TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  date TEXT,
  start_time TEXT,
  sport TEXT,
  name TEXT,
  duration_sec INTEGER,
  load REAL,
  raw_json TEXT NOT NULL,
  planned_workout_id INTEGER,
  weather_json TEXT,
  synced_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wellness_daily (
  date TEXT PRIMARY KEY,
  raw_json TEXT NOT NULL,
  synced_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS icu_events (
  event_id INTEGER PRIMARY KEY,
  external_id TEXT,
  date TEXT,
  end_date TEXT,
  category TEXT,
  type TEXT,
  name TEXT,
  payload_json TEXT NOT NULL,
  synced_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_windows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  start_date TEXT NOT NULL,
  weeks INTEGER NOT NULL,
  macro_json TEXT NOT NULL,
  alerts_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS planned_workouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_window_id INTEGER,
  date TEXT NOT NULL,
  start_time TEXT,
  sport TEXT NOT NULL,
  family TEXT,
  template_id TEXT,
  variant_minutes INTEGER,
  indoor INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  purpose TEXT,
  cues_json TEXT,
  why TEXT,
  success_criterion TEXT,
  description TEXT,
  steps_json TEXT,
  duration_min INTEGER,
  expected_load REAL,
  primary_stimulus TEXT,
  key_session INTEGER NOT NULL DEFAULT 0,
  phase TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  source TEXT NOT NULL DEFAULT 'planner',
  external_id TEXT UNIQUE,
  icu_event_id INTEGER,
  locked INTEGER NOT NULL DEFAULT 0,
  weather_adjusted INTEGER NOT NULL DEFAULT 0,
  weather_note TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_planned_date ON planned_workouts(date);
CREATE INDEX IF NOT EXISTS idx_planned_status ON planned_workouts(status);
CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(date);

CREATE TABLE IF NOT EXISTS weather_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fetched_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS weather_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  planned_workout_id INTEGER,
  date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'forecast',
  level INTEGER NOT NULL DEFAULT 0,
  hazard TEXT,
  rules_json TEXT,
  action TEXT,
  reason TEXT,
  evaluation_json TEXT,
  status TEXT NOT NULL DEFAULT 'advisory',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_weather_adj_workout ON weather_adjustments(planned_workout_id);

CREATE TABLE IF NOT EXISTS manual_weather_overrides (
  date TEXT PRIMARY KEY,
  tags_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS post_workout_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id TEXT,
  planned_workout_id INTEGER,
  completion TEXT NOT NULL,
  rpe INTEGER,
  feel TEXT,
  pain INTEGER NOT NULL DEFAULT 0,
  pain_area TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS readiness_daily (
  date TEXT PRIMARY KEY,
  score REAL,
  status TEXT,
  confidence TEXT,
  action_ceiling TEXT,
  drivers_json TEXT,
  components_json TEXT,
  flags_json TEXT,
  summary TEXT,
  override TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkins (
  date TEXT PRIMARY KEY,
  sleep_quality INTEGER,
  energy INTEGER,
  soreness INTEGER,
  stress INTEGER,
  illness INTEGER NOT NULL DEFAULT 0,
  pain INTEGER NOT NULL DEFAULT 0,
  pain_area TEXT,
  comments TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT,
  diff_json TEXT NOT NULL,
  planned_workout_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details_json TEXT
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL
);
`;

export function getDb(): DatabaseSync {
  const g = globalThis as GlobalWithDb;
  if (!g.__coachDb) {
    const dbPath = path.join(dataDir(), 'coach.sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    db.exec(SCHEMA);
    g.__coachDb = db;
  }
  return g.__coachDb;
}

export function all<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[] {
  return getDb().prepare(sql).all(...params) as unknown as T[];
}

export function get<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return getDb().prepare(sql).get(...params) as unknown as T | undefined;
}

export function run(sql: string, ...params: SQLInputValue[]): { changes: number; lastInsertRowid: number } {
  const res = getDb().prepare(sql).run(...params);
  return { changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) };
}

export function exec(sql: string): void {
  getDb().exec(sql);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function getState(key: string): string | undefined {
  const row = get<{ value: string }>('SELECT value FROM app_state WHERE key = ?', key);
  return row?.value;
}

export function setState(key: string, value: string): void {
  run(
    'INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    key,
    value,
    nowIso(),
  );
}

export function deleteState(key: string): void {
  run('DELETE FROM app_state WHERE key = ?', key);
}

export function getJsonState<T>(key: string, fallback: T): T {
  const raw = getState(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function audit(action: string, details: Record<string, unknown> = {}, entity?: string, entityId?: string | number, actor = 'athlete'): void {
  run(
    'INSERT INTO audit_log (ts, actor, action, entity, entity_id, details_json) VALUES (?, ?, ?, ?, ?, ?)',
    nowIso(),
    actor,
    action,
    entity ?? null,
    entityId === undefined ? null : String(entityId),
    JSON.stringify(details),
  );
}

export function localDateString(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** 0 = Monday ... 6 = Sunday for a YYYY-MM-DD date. */
export function weekdayMon0(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun
  return (js + 6) % 7;
}

export function mondayOf(dateStr: string): string {
  return addDays(dateStr, -weekdayMon0(dateStr));
}
