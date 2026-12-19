import { getTemplateDef, renderWorkout } from './catalog';
import { sportFamilyFor } from './sports';
import type {
  PlannedSessionDraft,
  RenderStep,
  SportFamily,
  WeatherAction,
  WeatherEvaluation,
  WeatherSessionContext,
  WeatherSlot,
  WeatherTag,
} from './types';

const ACTION_RANK: Record<WeatherAction, number> = {
  none: 0,
  advisory: 1,
  warmup_extend: 1,
  intensity_cap: 2,
  time_shift: 3,
  duration_shorten: 3,
  indoor_variant: 4,
  downgrade_endurance: 4,
  swap_day: 5,
  rest: 6,
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function timeToMin(t?: string): number | null {
  if (!t) return null;
  const m = t.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function isWet(s: WeatherSlot): boolean {
  return (s.rainMm ?? 0) >= 0.2 || (s.precipProbabilityPct ?? 0) >= 50 || /rain|drizzle|shower|sleet/i.test(s.condition ?? '');
}

function isStormy(s: WeatherSlot): boolean {
  return Boolean(s.storm) || /thunder|lightning|storm|squall/i.test(s.condition ?? '');
}

function isIcy(s: WeatherSlot): boolean {
  return Boolean(s.snow) || /snow|sleet|freez|ice|hail/i.test(s.condition ?? '');
}

function pickSlot(slots: WeatherSlot[], date: string, startMin: number): WeatherSlot | undefined {
  const daySlots = slots.filter((s) => s.date === date);
  if (!daySlots.length) return undefined;
  const timed = daySlots.filter((s) => timeToMin(s.time) !== null && s.precision !== 'daily');
  if (!timed.length) {
    // Daily-only data: prefer computed worst case; keep object as daily.
    return daySlots.slice().sort((a, b) => (b.feelsLikeC ?? b.tempC ?? -99) - (a.feelsLikeC ?? a.tempC ?? -99))[0];
  }
  return timed.reduce((best, cur) => Math.abs((timeToMin(cur.time) as number) - startMin) < Math.abs((timeToMin(best.time) as number) - startMin) ? cur : best, timed[0]);
}

interface HazardHit {
  hazard: string;
  level: 1 | 2 | 3;
  rule: string;
  action: WeatherAction;
  weatherFactor?: number;
  note: string;
}

interface EvalOptions {
  sensitivity: 'low' | 'standard' | 'high';
  indoorAccess: boolean;
  isFixedOrLocked: boolean;
  advisoryOnly: boolean; // other/mixed sports
}

function evalSlotHazards(slot: WeatherSlot, session: WeatherSessionContext, opts: EvalOptions): HazardHit[] {
  const hits: HazardHit[] = [];
  const sens = opts.sensitivity;
  const heatShift = sens === 'high' ? -3 : sens === 'low' ? 3 : 0;
  const coldShift = sens === 'high' ? 2 : sens === 'low' ? -2 : 0;
  const feels = slot.feelsLikeC;
  const temp = slot.tempC;
  const reference = feels ?? (temp !== undefined ? temp + ((slot.humidityPct ?? 0) > 65 ? 2 : 0) : undefined);
  const family = sportFamilyFor(session.sport);
  const indoorAction: WeatherAction = opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : opts.advisoryOnly ? 'advisory' : 'rest';

  // ---- HEAT ----
  if (reference !== undefined || temp !== undefined) {
    const r = reference ?? temp!;
    const t = temp ?? reference!;
    if (r >= 36 + heatShift) {
      hits.push({
        hazard: 'heat', level: 3, rule: `heat_l3:feels>=${36 + heatShift}`, action: indoorAction,
        note: `Extreme heat (feels-like ${Math.round(r)}°C): no outdoor quality session. Indoor easy ≤45 min or rest.`,
      });
    } else if (r >= 32 + heatShift || t >= 35 + heatShift) {
      hits.push({
        hazard: 'heat', level: 2, rule: `heat_l2:feels>=${32 + heatShift}`, action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : opts.advisoryOnly ? 'advisory' : 'downgrade_endurance',
        note: `Strong heat (feels-like ${Math.round(r)}°C${t !== r ? `, air ${Math.round(t)}°C` : ''}): move key work indoors or to a cooler slot; otherwise downgrade to Z2 and shorten 20–30%.`,
      });
    } else if (r >= 28 + heatShift || t >= 30 + heatShift) {
      hits.push({
        hazard: 'heat', level: 1, rule: `heat_l1:feels>=${28 + heatShift}`, action: 'warmup_extend', weatherFactor: 0.95,
        note: `Warm conditions (feels-like ${Math.round(r)}°C): extend warm-up, cap work targets ~5%, hydrate and seek shade/early hours.`,
      });
    }
  }

  // ---- COLD ----
  if (reference !== undefined) {
    const r = reference;
    if (r <= 0 + coldShift || (isWet(slot) && r <= 5 + coldShift)) {
      hits.push({
        hazard: 'cold', level: 2, rule: `cold_l2:feels<=${0 + coldShift}`, action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : opts.advisoryOnly ? 'advisory' : 'downgrade_endurance',
        note: `Freezing/wet-cold conditions (feels-like ${Math.round(r)}°C): move intense work indoors, or downgrade outdoors to Z2/tempo with no max efforts.`,
      });
    } else if (r <= 5 + coldShift) {
      hits.push({
        hazard: 'cold', level: 1, rule: `cold_l1:feels<=${5 + coldShift}`, action: 'warmup_extend',
        note: `Cold conditions (feels-like ${Math.round(r)}°C): extend warm-up ~10 min, layer up and avoid long static stops.`,
      });
    }
  }

  // ---- WIND ----
  const wind = slot.windKmh ?? 0;
  const gust = slot.gustKmh ?? 0;
  if (wind > 0 || gust > 0) {
    if (wind >= 45 || gust >= 60) {
      hits.push({
        hazard: 'wind', level: 2, rule: 'wind_l2:wind>=45|gust>=60', action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : opts.advisoryOnly ? 'advisory' : 'downgrade_endurance',
        note: `Strong wind (${Math.round(wind)} km/h, gusts ${Math.round(gust)} km/h): key intervals indoors or downgrade outdoors to easy Z1–Z2.`,
      });
    } else if (wind >= 30 || gust >= 45) {
      hits.push({
        hazard: 'wind', level: 1, rule: 'wind_l1:wind>=30|gust>=45', action: 'advisory',
        note: `Windy (${Math.round(wind)} km/h, gusts ${Math.round(gust)} km/h): choose a sheltered route, no exposed/track sprint efforts; running by effort not pace.`,
      });
    }
  }

  // ---- RAIN / STORM / ICE (hard rules ignore sensitivity and indoorAccess for storm/ice) ----
  if (isStormy(slot)) {
    hits.push({
      hazard: 'storm', level: 3, rule: 'storm:lightning', action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : 'rest',
      note: 'Thunderstorm/lightning risk: never train outdoors. Indoor session or rest.',
    });
  }
  if (isIcy(slot)) {
    hits.push({
      hazard: 'ice', level: 2, rule: 'ice:snow_or_freeze', action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : 'rest',
      note: 'Snow/ice risk: no outdoor quality session. Indoor trainer/rower/cross-training or rest.',
    });
  }
  const rain = slot.rainMm ?? 0;
  const pop = slot.precipProbabilityPct ?? 0;
  if (!isStormy(slot)) {
    if (rain >= 5 || (slot.rainMm === undefined && pop >= 70)) {
      hits.push({
        hazard: 'rain', level: 2, rule: 'rain_l2:rain>=5mm|pop>=70', action: opts.indoorAccess && !opts.advisoryOnly ? 'indoor_variant' : opts.advisoryOnly ? 'advisory' : 'downgrade_endurance',
        note: `Heavy rain likely (${rain ? `${rain.toFixed(1)} mm` : `${Math.round(pop)}% chance`}): move key session indoors or to a dry slot; otherwise shorten/easy.`,
      });
    } else if (rain >= 0.2 || pop >= 40) {
      hits.push({
        hazard: 'rain', level: 1, rule: 'rain_l1:light', action: 'advisory',
        note: 'Light rain possible: wet-weather notes — grip, braking, visibility; easy endurance is fine.',
      });
    }
  }

  return hits;
}

function manualHits(tags: WeatherTag[], opts: EvalOptions): HazardHit[] {
  const hits: HazardHit[] = [];
  const indoorOrDowngrade = opts.advisoryOnly ? 'advisory' : opts.indoorAccess ? 'indoor_variant' : 'downgrade_endurance';
  const indoorOrRest: WeatherAction = opts.advisoryOnly ? 'advisory' : opts.indoorAccess ? 'indoor_variant' : 'rest';
  for (const tag of tags) {
    switch (tag) {
      case 'hot':
        hits.push({ hazard: 'heat', level: 1, rule: 'manual:hot', action: opts.advisoryOnly ? 'advisory' : 'warmup_extend', weatherFactor: 0.95, note: 'Manual tag: hot — extend warm-up, cap work targets ~5%, hydrate.' });
        break;
      case 'very_hot':
        hits.push({ hazard: 'heat', level: 2, rule: 'manual:very_hot', action: indoorOrDowngrade, note: 'Manual tag: very hot — move key work indoors or downgrade to Z2 and shorten.' });
        break;
      case 'cold':
        hits.push({ hazard: 'cold', level: 1, rule: 'manual:cold', action: 'warmup_extend', note: 'Manual tag: cold — extend warm-up ~10 min and layer up.' });
        break;
      case 'freezing':
        hits.push({ hazard: 'cold', level: 2, rule: 'manual:freezing', action: indoorOrDowngrade, note: 'Manual tag: freezing — move intense work indoors or downgrade outdoors to Z2/tempo.' });
        break;
      case 'windy':
        hits.push({ hazard: 'wind', level: 1, rule: 'manual:windy', action: 'advisory', note: 'Manual tag: windy — sheltered route, effort-based running, no exposed sprint efforts.' });
        break;
      case 'rain':
        hits.push({ hazard: 'rain', level: 2, rule: 'manual:rain', action: indoorOrDowngrade, note: 'Manual tag: rain — move key session indoors, to a dry slot, or downgrade to easy.' });
        break;
      case 'storm':
        hits.push({ hazard: 'storm', level: 3, rule: 'manual:storm', action: opts.advisoryOnly ? 'advisory' : opts.indoorAccess ? 'indoor_variant' : 'rest', note: 'Manual tag: storm/lightning — never outdoors. Indoor session or rest.' });
        break;
      case 'ice':
        hits.push({ hazard: 'ice', level: 2, rule: 'manual:ice', action: indoorOrRest, note: 'Manual tag: ice/snow — no outdoor quality session. Indoor or rest.' });
        break;
      case 'poor_air':
        hits.push({ hazard: 'air_quality', level: 2, rule: 'manual:poor_air', action: indoorOrDowngrade, note: 'Manual tag: poor air quality — train indoors or keep it easy/short outdoors.' });
        break;
      case 'ok':
      default:
        break;
    }
  }
  return hits;
}

function pickAlternativeSlot(slots: WeatherSlot[], current: WeatherSlot, session: WeatherSessionContext, opts: EvalOptions): WeatherSlot | undefined {
  if (current.precision === 'daily' || !current.time) return undefined;
  const candidates = slots
    .filter((s) => s.date === current.date && s.time && s.time !== current.time && s.precision !== 'daily')
    .map((s) => {
      const hits = evalSlotHazards(s, session, opts);
      const rank = hits.reduce((m, h) => Math.max(m, ACTION_RANK[h.action]), 0);
      const maxLevel = hits.reduce((m, h) => Math.max(m, h.level), 0);
      return { s, rank, maxLevel, feels: s.feelsLikeC ?? s.tempC ?? 0 };
    })
    .filter((c) => c.rank < 3 || c.maxLevel === 0) // only slots with no meaningful hazard (advisory/warm-up at most)
    .sort((a, b) => a.maxLevel - b.maxLevel || a.rank - b.rank || a.feels - b.feels);
  return candidates[0]?.s;
}

function emptyEvaluation(partial: Partial<WeatherEvaluation> & { headline: string; reason: string }): WeatherEvaluation {
  return {
    level: 0,
    hazard: 'none',
    hazards: [],
    rules: [],
    action: 'none',
    headline: partial.headline,
    reason: partial.reason,
    advisory: partial.advisory,
    confidence: partial.confidence ?? 'low',
    weatherFactor: partial.weatherFactor,
    slot: partial.slot,
    alternativeSlot: partial.alternativeSlot,
    allowedActions: partial.allowedActions ?? ['none'],
  };
}

export function evaluateWeather(input: {
  session: WeatherSessionContext;
  slots: WeatherSlot[];
  manualTags?: WeatherTag[];
  sensitivity?: 'low' | 'standard' | 'high';
  defaultStartTime?: string;
}): WeatherEvaluation {
  const { session } = input;
  const family = sportFamilyFor(session.sport);
  const sensitivity = input.sensitivity ?? 'standard';
  const indoorAccess = Boolean(session.indoorAccess);
  const advisoryOnly = family === 'other' || family === 'strength';
  const isFixedOrLocked = Boolean(session.isFixed || session.locked);

  // Indoor sessions (and strength, normally indoors) are unaffected by weather.
  if (session.indoor || family === 'strength') {
    return emptyEvaluation({ headline: 'Indoor session — weather does not apply', reason: 'Indoor sessions are not adjusted for outdoor conditions.', confidence: 'high', allowedActions: ['none'] });
  }

  const tags = (input.manualTags ?? []).filter(Boolean);
  const meaningfulTags = tags.filter((t) => t !== 'ok');
  const manualOnly = tags.length > 0;
  const slots = input.slots ?? [];
  const startMin = timeToMin(session.startTime) ?? timeToMin(input.defaultStartTime ?? '08:00') ?? 8 * 60;

  let slot: WeatherSlot | undefined;
  let hits: HazardHit[] = [];
  let confidence: WeatherEvaluation['confidence'] = 'high';

  if (manualOnly) {
    const opts: EvalOptions = { sensitivity, indoorAccess, isFixedOrLocked, advisoryOnly };
    hits = manualHits(meaningfulTags, opts);
    if (!hits.length) {
      return emptyEvaluation({ headline: 'Weather marked OK', reason: 'Manual weather tag: OK — no adjustment needed.', confidence: 'high', allowedActions: ['none'] });
    }
    confidence = 'high';
  } else {
    slot = pickSlot(slots, session.date, startMin);
    if (!slot) {
      return emptyEvaluation({ headline: 'No forecast data for this session', reason: 'No forecast slot exists for this date; no automatic weather adjustment was made.', confidence: 'low', allowedActions: ['none'] });
    }
    const precision = slot.precision ?? (slot.time ? 'hourly' : 'daily');
    const hasFeels = slot.feelsLikeC !== undefined;
    const hasTemp = slot.tempC !== undefined;
    confidence = precision === 'daily' ? 'medium' : hasFeels || hasTemp ? 'high' : 'low';
    if (precision === 'daily') confidence = 'medium';
    const opts: EvalOptions = { sensitivity, indoorAccess, isFixedOrLocked, advisoryOnly };
    hits = evalSlotHazards(slot, session, opts);
  }

  if (!hits.length) {
    return emptyEvaluation({
      headline: 'Conditions within normal range',
      reason: manualOnly ? 'Manual weather tags do not trigger any adjustment.' : 'Forecast conditions do not trigger heat, cold, wind, rain, ice or storm rules.',
      confidence, slot, allowedActions: ['none'],
    });
  }

  // Pick most restrictive hazard.
  const sortedByRank = [...hits].sort((a, b) => ACTION_RANK[b.action] - ACTION_RANK[a.action] || b.level - a.level);
  const primary = sortedByRank[0];
  let action: WeatherAction = primary.action;
  let alternativeSlot: WeatherSlot | undefined;

  const opts: EvalOptions = { sensitivity, indoorAccess, isFixedOrLocked, advisoryOnly };

  // Refine Level-2 heat/wind/rain actions: if no indoor access, try a safer same-day slot before downgrading.
  if (action === 'downgrade_endurance' && slot) {
    const alt = pickAlternativeSlot(slots, slot, session, opts);
    if (alt && (primary.hazard === 'heat' || primary.hazard === 'rain' || primary.hazard === 'wind' || primary.hazard === 'cold')) {
      alternativeSlot = alt;
      action = 'time_shift';
    }
  }

  // Heat/cold/wind Level 2 with indoor access: alternative slot at least ~3°C cooler may be offered alongside indoor.
  if (action === 'indoor_variant' && slot && (primary.hazard === 'heat' || primary.hazard === 'rain' || primary.hazard === 'wind') && slot.precision !== 'daily' && slot.time) {
    const alt = pickAlternativeSlot(slots, slot, session, opts);
    if (alt) {
      if (primary.hazard === 'heat' && (alt.feelsLikeC ?? alt.tempC ?? 99) <= (slot.feelsLikeC ?? slot.tempC ?? 0) - 3) alternativeSlot = alt;
      else if (primary.hazard === 'rain' && !isWet(alt)) alternativeSlot = alt;
      else if (primary.hazard === 'wind' && (alt.windKmh ?? 99) <= 24) alternativeSlot = alt;
    }
  }

  if (isFixedOrLocked || advisoryOnly) {
    action = 'advisory';
  }

  const level = Math.max(...hits.map((h) => h.level)) as 1 | 2 | 3;
  const hazards = Array.from(new Set(hits.map((h) => h.hazard)));
  const rules = hits.map((h) => h.rule);
  const hazardLabel = hazards.length > 1 ? 'multiple hazards' : hazards[0];
  const levelLabel = level === 3 ? 'extreme' : level === 2 ? 'strong' : 'moderate';
  const headline = isFixedOrLocked
    ? `Advisory only — ${hazardLabel} (${levelLabel})`
    : `${capitalize(hazardLabel)} ${levelLabel} — ${actionHeadline(action)}`;
  const reasonParts = hits.map((h) => h.note);
  if (alternativeSlot?.time) reasonParts.push(`Safer slot available around ${alternativeSlot.time}${alternativeSlot.feelsLikeC !== undefined ? ` (feels ${Math.round(alternativeSlot.feelsLikeC)}°C)` : ''}.`);
  if (isFixedOrLocked) reasonParts.push('This session is fixed/locked — it will not be moved or edited; only an advisory is shown.');
  if (advisoryOnly) reasonParts.push('For this sport only a weather advisory is applied.');
  const reason = reasonParts.join(' ');

  const allowed: WeatherAction[] = [];
  if (action !== 'advisory') allowed.push(action);
  if (indoorAccess && !advisoryOnly && !isFixedOrLocked && action !== 'indoor_variant') allowed.push('indoor_variant');
  if (alternativeSlot?.time && action !== 'time_shift' && !isFixedOrLocked) allowed.push('time_shift');
  if (action !== 'duration_shorten' && !isFixedOrLocked) allowed.push('duration_shorten');
  if (action !== 'downgrade_endurance' && !isFixedOrLocked && !advisoryOnly) allowed.push('downgrade_endurance');
  if (!isFixedOrLocked) allowed.push('advisory');
  allowed.push('rest');
  if (isFixedOrLocked || advisoryOnly) allowed.splice(0, allowed.length, 'advisory');

  return {
    level,
    hazard: hazardLabel,
    hazards,
    rules,
    action,
    headline,
    reason,
    advisory: hits.map((h) => h.note).join(' '),
    confidence,
    weatherFactor: hits.some((h) => h.weatherFactor) ? Math.min(...hits.map((h) => h.weatherFactor ?? 1)) : undefined,
    slot,
    alternativeSlot,
    allowedActions: Array.from(new Set(allowed)),
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function actionHeadline(action: WeatherAction): string {
  switch (action) {
    case 'advisory': return 'advisory only';
    case 'warmup_extend': return 'extend warm-up & cap intensity slightly';
    case 'intensity_cap': return 'cap intensity';
    case 'time_shift': return 'move to a safer slot';
    case 'indoor_variant': return 'use indoor variant';
    case 'duration_shorten': return 'shorten session';
    case 'downgrade_endurance': return 'downgrade to endurance';
    case 'swap_day': return 'swap day';
    case 'rest': return 'rest or very easy only';
    default: return 'no change';
  }
}

/* -------------------------------------------------------------------------- */
/*  Applying an evaluation to a planned draft                                 */
/* -------------------------------------------------------------------------- */

function familyEnduranceTemplate(family: SportFamily): string | null {
  switch (family) {
    case 'cycling': return 'cycling_endurance';
    case 'running': return 'running_easy';
    case 'swimming': return 'swimming_endurance';
    case 'rowing': return 'rowing_steady';
    case 'generic': return 'generic_easy';
    case 'strength': return 'strength_core_durability';
    default: return null;
  }
}

function familyRecoveryTemplate(family: SportFamily): string | null {
  switch (family) {
    case 'cycling': return 'cycling_recovery';
    case 'running': return 'running_easy';
    case 'swimming': return 'swimming_technique';
    case 'rowing': return 'rowing_steady';
    case 'generic': return 'generic_easy';
    case 'strength': return 'strength_core_durability';
    default: return null;
  }
}

/**
 * Turn a weather evaluation into a concrete, still-valid workout draft.
 * Returns null when the recommended action is rest (athlete approval still required before removing anything).
 */
export function applyWeatherToDraft(
  draft: PlannedSessionDraft,
  evaluation: WeatherEvaluation,
  opts?: { indoorAccess?: boolean },
): PlannedSessionDraft | null {
  const action = evaluation.action;
  if (action === 'rest') return null;
  if (action === 'none' || action === 'advisory') {
    return { ...draft, cues: [...draft.cues.filter((c) => !c.startsWith('Weather:'))] };
  }

  const family = draft.family ?? sportFamilyFor(draft.sport);
  const baseCues = draft.cues.filter((c) => !c.startsWith('Weather:'));
  const weatherCue = `Weather: ${evaluation.reason}`;
  const t = getTemplateDef(draft.templateId);

  if (action === 'time_shift' && evaluation.alternativeSlot?.time) {
    return {
      ...draft,
      startTime: evaluation.alternativeSlot.time,
      weatherAdjusted: true,
      cues: [...baseCues, weatherCue, 'Moved to a cooler/drier/safer forecast slot today.'],
    };
  }

  if (!t || t.family === 'other') {
    return { ...draft, weatherAdjusted: true, cues: [...baseCues, weatherCue] };
  }

  try {
    if (action === 'indoor_variant') {
      if (evaluation.level >= 3) {
        // Extreme: downgrade to a short easy indoor session, no outdoor quality.
        const easyId = familyRecoveryTemplate(family) ?? draft.templateId;
        const rendered = renderWorkout({ templateId: easyId, durationMinutes: Math.min(40, draft.durationMin), indoor: true });
        return {
          ...draft,
          templateId: rendered.templateId, variantMinutes: rendered.durationMin, indoor: true, title: `${rendered.title} — Indoor (weather)`,
          purpose: rendered.purpose, cues: [...rendered.cues, weatherCue], why: rendered.why, successCriterion: rendered.successCriterion,
          description: rendered.description, steps: rendered.steps, durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad,
          primaryStimulus: rendered.primaryStimulus, keySession: false, weatherAdjusted: true,
        };
      }
      const rendered = renderWorkout({ templateId: draft.templateId, durationMinutes: draft.variantMinutes, indoor: true });
      return {
        ...draft,
        templateId: rendered.templateId, variantMinutes: rendered.durationMin, indoor: true,
        title: rendered.title, purpose: rendered.purpose, cues: [...rendered.cues, weatherCue], why: rendered.why, successCriterion: rendered.successCriterion,
        description: rendered.description, steps: rendered.steps, durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad,
        primaryStimulus: rendered.primaryStimulus, weatherAdjusted: true,
      };
    }

    if (action === 'warmup_extend') {
      const rendered = renderWorkout({
        templateId: draft.templateId, durationMinutes: draft.variantMinutes, indoor: draft.indoor,
        warmupExtraMin: 8, weatherFactor: evaluation.weatherFactor,
      });
      return {
        ...draft,
        variantMinutes: rendered.durationMin, title: rendered.title, purpose: rendered.purpose,
        cues: [...rendered.cues, weatherCue], why: rendered.why, successCriterion: rendered.successCriterion,
        description: rendered.description, steps: rendered.steps, durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad,
        primaryStimulus: rendered.primaryStimulus, weatherFactor: evaluation.weatherFactor, weatherAdjusted: true,
      };
    }

    if (action === 'intensity_cap') {
      const factor = evaluation.weatherFactor ?? 0.95;
      const rendered = renderWorkout({ templateId: draft.templateId, durationMinutes: draft.variantMinutes, indoor: draft.indoor, weatherFactor: factor });
      return {
        ...draft,
        variantMinutes: rendered.durationMin, title: rendered.title, purpose: rendered.purpose,
        cues: [...rendered.cues, weatherCue], why: rendered.why, successCriterion: rendered.successCriterion,
        description: rendered.description, steps: rendered.steps, durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad,
        primaryStimulus: rendered.primaryStimulus, weatherFactor: factor, weatherAdjusted: true,
      };
    }

    if (action === 'duration_shorten') {
      const target = Math.max(20, Math.round((draft.durationMin * 0.75) / 5) * 5);
      const rendered = renderWorkout({ templateId: draft.templateId, durationMinutes: target, indoor: draft.indoor, weatherFactor: evaluation.weatherFactor });
      return {
        ...draft,
        variantMinutes: rendered.durationMin, title: rendered.title, purpose: rendered.purpose,
        cues: [...rendered.cues, weatherCue], why: rendered.why, successCriterion: rendered.successCriterion,
        description: rendered.description, steps: rendered.steps, durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad,
        primaryStimulus: rendered.primaryStimulus, weatherAdjusted: true,
      };
    }

    if (action === 'downgrade_endurance') {
      const easyId = familyEnduranceTemplate(family) ?? draft.templateId;
      const target = Math.max(20, Math.round((Math.min(draft.durationMin, 75) * 0.85) / 5) * 5);
      const rendered = renderWorkout({ templateId: easyId, durationMinutes: target, indoor: draft.indoor });
      return {
        ...draft,
        templateId: rendered.templateId, variantMinutes: rendered.durationMin, indoor: draft.indoor,
        title: rendered.title, purpose: rendered.purpose, cues: [...rendered.cues, weatherCue],
        why: 'Weather downgrade: keep the aerobic habit and stay safe; the skipped key stimulus is held for progression review.',
        successCriterion: rendered.successCriterion, description: rendered.description, steps: rendered.steps,
        durationMin: rendered.durationMin, expectedLoad: rendered.expectedLoad, primaryStimulus: rendered.primaryStimulus,
        keySession: false, weatherAdjusted: true,
      };
    }
  } catch {
    // Fall back to a conservative advisory if rendering fails for any reason.
    return { ...draft, weatherAdjusted: true, cues: [...baseCues, weatherCue] };
  }

  return { ...draft, cues: [...baseCues, weatherCue] };
}

export type { RenderStep };
