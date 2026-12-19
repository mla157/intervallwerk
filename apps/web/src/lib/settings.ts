import { get, run } from './db';

export interface AppSettings {
  horizonWeeks: number;
  primarySport: string;
  enabledSports: string[];
  planDay: number;
  restDay: number | null;
  maxHardDays: number;
  rampRate: number;
  indoorAccess: boolean;
  weatherEnabled: boolean;
  weatherForecastLocationId: number | null;
  weatherSensitivity: 'low' | 'standard' | 'high';
  defaultStartTime: string;
  weekdayStartTimes: Record<string, string>;
  unitTemp: 'C' | 'F';
  unitsDistance: 'metric' | 'imperial';
}

export const DEFAULT_SETTINGS: AppSettings = {
  horizonWeeks: 2,
  primarySport: 'Ride',
  enabledSports: ['Ride'],
  planDay: 6,
  restDay: 0,
  maxHardDays: 2,
  rampRate: 4,
  indoorAccess: true,
  weatherEnabled: true,
  weatherForecastLocationId: null,
  weatherSensitivity: 'standard',
  defaultStartTime: '08:00',
  weekdayStartTimes: {},
  unitTemp: 'C',
  unitsDistance: 'metric',
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function sanitizeSettings(input: Partial<AppSettings> | null | undefined): AppSettings {
  const merged: AppSettings = { ...DEFAULT_SETTINGS, ...(input ?? {}) };
  merged.horizonWeeks = clamp(Math.round(Number(merged.horizonWeeks) || 2), 1, 16);
  merged.maxHardDays = clamp(Math.round(Number(merged.maxHardDays) || 2), 1, 3);
  merged.rampRate = clamp(Number(merged.rampRate) || 4, 1, 7);
  merged.planDay = clamp(Math.round(Number(merged.planDay)), 0, 6);
  merged.restDay =
    merged.restDay === null || merged.restDay === undefined || Number.isNaN(Number(merged.restDay))
      ? null
      : clamp(Math.round(Number(merged.restDay)), 0, 6);
  merged.enabledSports = Array.isArray(merged.enabledSports) && merged.enabledSports.length
    ? Array.from(new Set(merged.enabledSports.map(String)))
    : [merged.primarySport || 'Ride'];
  if (!merged.enabledSports.includes(merged.primarySport)) merged.enabledSports.unshift(merged.primarySport);
  merged.weatherSensitivity = ['low', 'standard', 'high'].includes(merged.weatherSensitivity)
    ? merged.weatherSensitivity
    : 'standard';
  merged.weatherForecastLocationId =
    merged.weatherForecastLocationId === null || merged.weatherForecastLocationId === undefined
      ? null
      : Number(merged.weatherForecastLocationId);
  if (!/^\d{2}:\d{2}$/.test(merged.defaultStartTime || '')) merged.defaultStartTime = '08:00';
  merged.unitTemp = merged.unitTemp === 'F' ? 'F' : 'C';
  merged.unitsDistance = merged.unitsDistance === 'imperial' ? 'imperial' : 'metric';
  merged.weekdayStartTimes = merged.weekdayStartTimes && typeof merged.weekdayStartTimes === 'object' ? merged.weekdayStartTimes : {};
  return merged;
}

export function getSettings(): AppSettings {
  const row = get<{ json: string }>('SELECT json FROM settings WHERE id = 1');
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(row.json) as Partial<AppSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const next = sanitizeSettings({ ...getSettings(), ...patch });
  run(
    'INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json',
    JSON.stringify(next),
  );
  return next;
}

export function startTimeForDate(date: string, settings: AppSettings, weekdayMon0: number): string {
  return settings.weekdayStartTimes[String(weekdayMon0)] || settings.defaultStartTime || '08:00';
}

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const SPORT_OPTIONS: Array<{ value: string; label: string; family: string }> = [
  { value: 'Ride', label: 'Cycling (Road / General)', family: 'cycling' },
  { value: 'VirtualRide', label: 'Cycling (Indoor / Virtual)', family: 'cycling' },
  { value: 'GravelRide', label: 'Gravel / MTB', family: 'cycling' },
  { value: 'Run', label: 'Running', family: 'running' },
  { value: 'TrailRun', label: 'Trail Running', family: 'running' },
  { value: 'Swim', label: 'Swimming', family: 'swimming' },
  { value: 'OpenWaterSwim', label: 'Open-water Swimming', family: 'swimming' },
  { value: 'Rowing', label: 'Rowing', family: 'rowing' },
  { value: 'WeightTraining', label: 'Strength Training', family: 'strength' },
  { value: 'Hike', label: 'Hiking / Trekking', family: 'generic' },
  { value: 'Walk', label: 'Walking', family: 'generic' },
  { value: 'NordicSki', label: 'Cross-country Skiing', family: 'generic' },
  { value: 'Other', label: 'Other', family: 'other' },
];

export function sportLabel(type: string): string {
  return SPORT_OPTIONS.find((s) => s.value === type)?.label ?? type;
}
