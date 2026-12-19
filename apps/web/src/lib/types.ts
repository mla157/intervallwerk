export interface PlannedWorkoutRow {
  id: number;
  plan_window_id: number | null;
  date: string;
  start_time: string | null;
  sport: string;
  family: string | null;
  template_id: string | null;
  variant_minutes: number | null;
  indoor: number;
  title: string;
  purpose: string | null;
  cues_json: string | null;
  why: string | null;
  success_criterion: string | null;
  description: string | null;
  steps_json: string | null;
  duration_min: number | null;
  expected_load: number | null;
  primary_stimulus: string | null;
  key_session: number;
  phase: string | null;
  status: string;
  source: string;
  external_id: string | null;
  icu_event_id: number | null;
  locked: number;
  weather_adjusted: number;
  weather_note: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanWindowRow {
  id: number;
  start_date: string;
  weeks: number;
  macro_json: string;
  alerts_json: string;
  created_at: string;
  is_active: number;
}

export interface FixedSessionRow {
  id: number;
  title: string;
  sport: string;
  weekday: number | null;
  date: string | null;
  start_time: string | null;
  duration_min: number;
  intensity: string;
  notes: string | null;
  created_at: string;
}

export interface GoalRow {
  id: number;
  kind: string;
  title: string;
  sport: string | null;
  date: string | null;
  priority: string | null;
  metric: string | null;
  target: number | null;
  notes: string | null;
  created_at: string;
}

export interface ActivityRow {
  id: string;
  date: string | null;
  start_time: string | null;
  sport: string | null;
  name: string | null;
  duration_sec: number | null;
  load: number | null;
  raw_json: string;
  planned_workout_id: number | null;
  weather_json: string | null;
  synced_at: string;
}

export interface FeedbackRow {
  id: number;
  activity_id: string | null;
  planned_workout_id: number | null;
  completion: string;
  rpe: number | null;
  feel: string | null;
  pain: number;
  pain_area: string | null;
  note: string | null;
  created_at: string;
}

export interface ReadinessRow {
  date: string;
  score: number | null;
  status: string;
  confidence: string;
  action_ceiling: string;
  drivers_json: string;
  components_json: string;
  flags_json: string;
  summary: string;
  override: string | null;
  updated_at: string;
}

export interface WeatherAdjustmentRow {
  id: number;
  planned_workout_id: number | null;
  date: string;
  source: string;
  level: number;
  hazard: string | null;
  rules_json: string | null;
  action: string | null;
  reason: string | null;
  evaluation_json: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface WeatherState {
  fetchedAt: string | null;
  locations: Array<{
    id?: number;
    label?: string;
    location?: string;
    enabled?: boolean;
    error?: string | null;
    slots: Array<{
      date: string;
      time?: string;
      tempC?: number;
      feelsLikeC?: number;
      humidityPct?: number;
      windKmh?: number;
      gustKmh?: number;
      rainMm?: number;
      snowMm?: number;
      precipProbabilityPct?: number;
      snow?: boolean;
      storm?: boolean;
      condition?: string;
      precision?: 'hourly' | 'daily';
    }>;
  }>;
  warnings: string[];
}

export interface ProposalRow {
  id: number;
  source: string;
  title: string;
  reason: string | null;
  diff_json: string;
  planned_workout_id: number | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
}
