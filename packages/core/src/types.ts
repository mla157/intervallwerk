export type SportFamily = 'cycling' | 'running' | 'swimming' | 'rowing' | 'strength' | 'generic' | 'other';

export type Phase = 'base' | 'build' | 'peak' | 'taper' | 'recovery';

export type GoalKind = 'event' | 'performance' | 'consistency';

export type WeatherTag = 'hot' | 'very_hot' | 'cold' | 'freezing' | 'windy' | 'rain' | 'storm' | 'ice' | 'poor_air' | 'ok';

export type WeatherAction =
  | 'none'
  | 'advisory'
  | 'warmup_extend'
  | 'intensity_cap'
  | 'time_shift'
  | 'indoor_variant'
  | 'duration_shorten'
  | 'downgrade_endurance'
  | 'swap_day'
  | 'rest';

export interface RenderStep {
  kind: 'section' | 'step' | 'text';
  label?: string;
  repeats?: number;
  durationMin?: number;
  target?: string;
  text?: string;
}

export interface WorkoutTemplate {
  id: string;
  family: SportFamily;
  name: string;
  primaryStimulus: string;
  keyEligible: boolean;
  phases: Phase[];
  variantsMinutes: number[];
  indoorSupported: boolean;
  purpose: string;
  cues: string[];
  why: string;
  successCriterion: string;
}

export interface RenderWorkoutOptions {
  templateId: string;
  durationMinutes?: number;
  indoor?: boolean;
  weatherFactor?: number;
  warmupExtraMin?: number;
  titleOverride?: string;
}

export interface RenderedWorkout {
  templateId: string;
  title: string;
  family: SportFamily;
  primaryStimulus: string;
  durationMin: number;
  indoor: boolean;
  description: string;
  steps: RenderStep[];
  expectedLoad: number;
  cues: string[];
  purpose: string;
  why: string;
  successCriterion: string;
}

export interface Goal {
  id?: string;
  kind: GoalKind;
  title: string;
  sport?: string;
  date?: string;
  priority?: 'A' | 'B' | 'C';
  metric?: string;
  target?: number;
  notes?: string;
}

export interface AvailabilityDay {
  /** 0 = Monday ... 6 = Sunday */
  weekday: number;
  available: boolean;
  maxMinutes: number;
  preferredTime?: string;
}

export interface FixedSession {
  id?: string;
  title: string;
  sport: string;
  /** 0 = Monday ... 6 = Sunday */
  weekday?: number;
  date?: string;
  startTime?: string;
  durationMin: number;
  intensity: 'easy' | 'moderate' | 'hard';
  notes?: string;
}

export interface PlanConstraints {
  maxHardDays?: number;
  rampRate?: number;
  restDay?: number;
  level?: 'intermediate' | 'advanced';
  indoorAccess?: boolean;
}

export interface PlanRequest {
  startDate: string;
  weeks: number;
  primarySport?: string;
  enabledSports?: string[];
  goals?: Goal[];
  availability?: AvailabilityDay[];
  fixedSessions?: FixedSession[];
  constraints?: PlanConstraints;
  currentCtl?: number;
  currentAtl?: number;
  seed?: number;
}

export interface RenderStepSection extends RenderStep {}

export interface PlannedSessionDraft {
  date: string;
  startTime?: string;
  sport: string;
  family: SportFamily;
  templateId: string;
  variantMinutes: number;
  indoor: boolean;
  title: string;
  purpose: string;
  cues: string[];
  why: string;
  successCriterion: string;
  description: string;
  steps: RenderStep[];
  durationMin: number;
  expectedLoad: number;
  primaryStimulus: string;
  keySession: boolean;
  phase: Phase;
  weatherFactor?: number;
  weatherAdjusted?: boolean;
}

export interface PlanWeek {
  weekNumber: number;
  startDate: string;
  phase: Phase;
  focus: string;
  targetLoad: number;
  targetHours: number;
  targetCtl: number;
  isRecoveryWeek: boolean;
  keyStimuli: string[];
  notes: string;
}

export interface GeneratedPlan {
  startDate: string;
  endDate: string;
  weeks: PlanWeek[];
  sessions: PlannedSessionDraft[];
  alerts: string[];
}

export interface WellnessDay {
  date: string;
  hrv?: number | null;
  hrvSDNN?: number | null;
  restingHR?: number | null;
  sleepSecs?: number | null;
  sleepScore?: number | null;
  sleepQuality?: number | null;
  soreness?: number | null;
  fatigue?: number | null;
  stress?: number | null;
  mood?: number | null;
  motivation?: number | null;
  injury?: number | null;
  readiness?: number | null;
  ctl?: number | null;
  atl?: number | null;
  rampRate?: number | null;
  weight?: number | null;
}

export interface Checkin {
  /** 1 = poor ... 5 = great */
  sleepQuality?: 1 | 2 | 3 | 4 | 5;
  /** 1 = empty ... 5 = fresh */
  energy?: 1 | 2 | 3 | 4 | 5;
  /** 1 = none ... 5 = severe */
  soreness?: 1 | 2 | 3 | 4 | 5;
  /** 1 = low ... 5 = high */
  stress?: 1 | 2 | 3 | 4 | 5;
  illness?: boolean;
  pain?: boolean;
  painArea?: string;
  comments?: string;
}

export interface ReadinessDriver {
  key: string;
  label: string;
  direction: 'positive' | 'negative' | 'neutral';
  detail: string;
}

export interface ReadinessResult {
  date: string;
  score: number | null;
  status: 'green' | 'amber' | 'red' | 'checkin';
  confidence: 'high' | 'medium' | 'low' | 'none';
  drivers: ReadinessDriver[];
  components: Record<string, number | null>;
  flags: string[];
  actionCeiling: 'proceed' | 'cap' | 'rest';
  summary: string;
}

export interface WeatherSlot {
  date: string;
  /** HH:mm */
  time?: string;
  tempC?: number;
  feelsLikeC?: number;
  humidityPct?: number;
  windKmh?: number;
  gustKmh?: number;
  rainMm?: number;
  precipProbabilityPct?: number;
  snow?: boolean;
  storm?: boolean;
  condition?: string;
  precision?: 'hourly' | 'daily';
}

export interface WeatherSessionContext {
  date: string;
  startTime?: string;
  sport: string;
  indoor?: boolean;
  primaryStimulus?: string;
  durationMin?: number;
  isFixed?: boolean;
  locked?: boolean;
  indoorAccess?: boolean;
}

export interface WeatherEvaluation {
  level: 0 | 1 | 2 | 3;
  hazard: string;
  hazards: string[];
  rules: string[];
  action: WeatherAction;
  headline: string;
  reason: string;
  advisory?: string;
  confidence: 'high' | 'medium' | 'low';
  weatherFactor?: number;
  slot?: WeatherSlot;
  alternativeSlot?: WeatherSlot;
  allowedActions: WeatherAction[];
}
