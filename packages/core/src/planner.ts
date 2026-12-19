import { getTemplateDef, listTemplates, nearestVariant, renderWorkout } from './catalog';
import { sportFamilyFor } from './sports';
import type {
  AvailabilityDay,
  FixedSession,
  GeneratedPlan,
  Goal,
  Phase,
  PlanRequest,
  PlanWeek,
  PlannedSessionDraft,
  PlanConstraints,
  SportFamily,
} from './types';

/* ----------------------------- date helpers ----------------------------- */

function utc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(dateStr: string, days: number): string {
  return new Date(utc(dateStr) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayMon0(dateStr: string): number {
  return (new Date(utc(dateStr)).getUTCDay() + 6) % 7;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------- variety -------------------------------- */

export interface StimulusRecord {
  date: string;
  stimulus: string;
  sport: string;
}

function stimulusKey(sport: string, stimulus: string): string {
  return `${sportFamilyFor(sport)}::${stimulus}`;
}

/** Exported guard: same sport + primary stimulus at most once per 7 days and twice per rolling 21 days. */
export function checkVarietyGuard(
  recent: StimulusRecord[],
  candidate: StimulusRecord,
): { allowed: boolean; reason?: string } {
  if (candidate.stimulus === 'race_sim' || candidate.stimulus === 'test') return { allowed: true };
  const key = stimulusKey(candidate.sport, candidate.stimulus);
  const candMs = utc(candidate.date);
  let in7 = 0;
  let in21 = 0;
  for (const r of recent) {
    if (stimulusKey(r.sport, r.stimulus) !== key) continue;
    const delta = (candMs - utc(r.date)) / 86_400_000;
    if (delta < 0) continue; // future/other records don't block
    if (delta < 7) in7 += 1;
    if (delta < 21) in21 += 1;
  }
  if (in7 >= 1) return { allowed: false, reason: `Same stimulus (${key}) already planned within 7 days` };
  if (in21 >= 2) return { allowed: false, reason: `Same stimulus (${key}) already planned twice within 21 days` };
  return { allowed: true };
}

/* ------------------------------ templates ------------------------------- */

const QUALITY_TEMPLATES: Record<string, Partial<Record<string, string>>> = {
  cycling: {
    tempo: 'cycling_tempo',
    sweet_spot: 'cycling_sweet_spot',
    torque: 'cycling_torque',
    threshold: 'cycling_threshold',
    vo2: 'cycling_vo2',
    anaerobic: 'cycling_anaerobic',
    sprints: 'cycling_sprints',
  },
  running: { tempo: 'running_tempo', threshold: 'running_threshold', vo2: 'running_vo2', hills: 'running_hills' },
  swimming: { threshold: 'swimming_css', endurance: 'swimming_openwater' },
  rowing: { threshold: 'rowing_threshold', vo2: 'rowing_intervals' },
};

function qualityTemplate(family: SportFamily, stimulus: string): string | null {
  return QUALITY_TEMPLATES[family]?.[stimulus] ?? null;
}

function qualityStimuliFor(family: SportFamily, phase: Phase, weekInBlock: number): string[] {
  if (family === 'cycling') {
    if (phase === 'base') return weekInBlock % 2 === 0 ? ['sweet_spot', 'torque', 'tempo', 'threshold'] : ['tempo', 'sweet_spot', 'torque', 'threshold'];
    if (phase === 'build') return weekInBlock % 2 === 0 ? ['threshold', 'vo2', 'sweet_spot', 'tempo', 'torque'] : ['vo2', 'threshold', 'torque', 'tempo', 'sweet_spot'];
    if (phase === 'peak') return weekInBlock % 2 === 0 ? ['threshold', 'vo2', 'anaerobic', 'sprints', 'tempo'] : ['vo2', 'anaerobic', 'threshold', 'sprints', 'torque'];
    if (phase === 'taper') return ['threshold', 'sprints', 'vo2'];
    return [];
  }
  if (family === 'running') {
    if (phase === 'base') return weekInBlock % 2 === 0 ? ['tempo', 'hills'] : ['hills', 'tempo'];
    if (phase === 'build') return weekInBlock % 2 === 0 ? ['threshold', 'vo2', 'hills'] : ['vo2', 'threshold', 'hills'];
    if (phase === 'peak') return ['threshold', 'vo2'];
    if (phase === 'taper') return ['threshold', 'vo2'];
    return [];
  }
  if (family === 'swimming') return phase === 'taper' ? ['threshold'] : ['threshold', 'endurance'];
  if (family === 'rowing') return phase === 'taper' ? ['threshold'] : ['threshold', 'vo2'];
  return [];
}

function defaultSportFor(family: SportFamily): string {
  switch (family) {
    case 'cycling': return 'Ride';
    case 'running': return 'Run';
    case 'swimming': return 'Swim';
    case 'rowing': return 'Rowing';
    case 'strength': return 'WeightTraining';
    case 'generic': return 'Hike';
    default: return 'Other';
  }
}

/* ----------------------------- availability ----------------------------- */

interface DayInfo {
  date: string;
  weekday: number;
  available: boolean;
  maxMinutes: number;
  preferredTime?: string;
}

function buildDefaultAvailability(restDay: number): Map<number, { available: boolean; maxMinutes: number; preferredTime?: string }> {
  const map = new Map<number, { available: boolean; maxMinutes: number; preferredTime?: string }>();
  const mins = [0, 60, 60, 60, 50, 95, 75]; // Mon..Sun
  const times = ['18:00', '18:00', '18:00', '18:00', '18:00', '09:00', '09:30'];
  for (let d = 0; d < 7; d += 1) {
    const isRest = d === restDay;
    map.set(d, { available: !isRest && mins[d] > 0, maxMinutes: isRest ? 0 : mins[d], preferredTime: times[d] });
  }
  return map;
}

function availabilityMap(days: AvailabilityDay[] | undefined, restDay: number): Map<number, { available: boolean; maxMinutes: number; preferredTime?: string }> {
  if (!days || !days.length) return buildDefaultAvailability(restDay);
  const map = new Map<number, { available: boolean; maxMinutes: number; preferredTime?: string }>();
  for (let d = 0; d < 7; d += 1) {
    const found = days.find((x) => x.weekday === d);
    if (found) map.set(d, { available: found.available && (restDay < 0 || d !== restDay), maxMinutes: found.maxMinutes, preferredTime: found.preferredTime });
    else map.set(d, { available: restDay < 0 || d !== restDay, maxMinutes: 0 });
  }
  return map;
}

function preferredVariantAtMost(templateId: string, maxMinutes: number, preferred: number): number | null {
  const t = getTemplateDef(templateId);
  if (!t) return null;
  const allowed = [...t.variantsMinutes].sort((a, b) => a - b).filter((v) => v <= maxMinutes);
  if (!allowed.length) return null;
  const target = Math.min(preferred, maxMinutes);
  return allowed.reduce((best, cur) => (Math.abs(cur - target) < Math.abs(best - target) ? cur : best), allowed[0]);
}

function sessionStartTime(day: DayInfo, fixedByDate: Map<string, FixedSession[]>): string {
  if (fixedByDate.get(day.date)?.some((f) => f.startTime)) return day.preferredTime ?? (day.weekday >= 5 ? '09:00' : '18:00');
  return day.preferredTime ?? (day.weekday >= 5 ? '09:00' : '18:00');
}

/* -------------------------------- planner ------------------------------- */

export function generatePlan(request: PlanRequest): GeneratedPlan {
  const alerts: string[] = [];
  const rawWeeks = Math.round(Number(request.weeks));
  if (!Number.isFinite(rawWeeks) || rawWeeks < 1) throw new RangeError('Plan length must be at least 1 week');
  let weeksCount = rawWeeks;
  if (weeksCount > 16) {
    alerts.push(`Plan capped at 16 weeks (requested ${weeksCount}).`);
    weeksCount = 16;
  }
  const startDate = request.startDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new RangeError('startDate must be YYYY-MM-DD');
  const endDate = addDays(startDate, weeksCount * 7 - 1);
  const primarySport = request.primarySport || 'Ride';
  const primaryFamily = sportFamilyFor(primarySport);
  const enabledSports = Array.from(new Set([primarySport, ...(request.enabledSports?.length ? request.enabledSports : [primarySport])]));
  const selectedFamilies = new Set(enabledSports.map((s) => sportFamilyFor(s)));
  const constraints: PlanConstraints = request.constraints ?? {};
  const ramp = clamp(Number(constraints.rampRate ?? 4), 1, 7);
  const maxHardDays = clamp(Math.round(Number(constraints.maxHardDays ?? 2)), 1, 3);
  const restDay = constraints.restDay === undefined ? 0 : constraints.restDay; // -1 or null-like => flexible
  const indoorAccess = constraints.indoorAccess !== false;
  const currentCtl = clamp(Number(request.currentCtl ?? 45), 1, 120);
  const avail = availabilityMap(request.availability, restDay);
  const fixedSessions = request.fixedSessions ?? [];

  /* ---- fixed sessions across the whole window ---- */
  const fixedByDate = new Map<string, FixedSession[]>();
  for (const f of fixedSessions) {
    if (!f || !f.sport) continue;
    if (f.weekday !== undefined && f.weekday !== null) {
      for (let i = 0; i < weeksCount * 7; i += 1) {
        const d = addDays(startDate, i);
        if (weekdayMon0(d) === f.weekday) {
          const arr = fixedByDate.get(d) ?? [];
          arr.push(f);
          fixedByDate.set(d, arr);
        }
      }
    } else if (f.date && f.date >= startDate && f.date <= endDate) {
      const arr = fixedByDate.get(f.date) ?? [];
      arr.push(f);
      fixedByDate.set(f.date, arr);
    }
  }

  /* ---- choose controlling goal ---- */
  const goals = (request.goals ?? []).filter((g) => Boolean(g && g.title));
  const datedWithin = goals
    .filter((g) => g.date && g.date >= startDate && g.date <= endDate)
    .sort((a, b) => {
      const pa = a.priority === 'A' ? 0 : a.priority === 'B' ? 1 : a.priority === 'C' ? 2 : 3;
      const pb = b.priority === 'A' ? 0 : b.priority === 'B' ? 1 : b.priority === 'C' ? 2 : 3;
      return pa - pb || (a.date! < b.date! ? -1 : 1);
    });
  // Only an A-priority goal within the window drives periodization and taper.
  const controllingGoal = datedWithin.find((g) => g.priority === 'A');
  const futureA = goals.find((g) => g.priority === 'A' && g.date && g.date > endDate);
  if (futureA) alerts.push(`A goal “${futureA.title}” is outside this ${weeksCount}-week window — window rolls forward; taper is added once it enters the 16-week horizon.`);
  for (const tuneUp of datedWithin.filter((g) => g.priority === 'B' || g.priority === 'C')) {
    alerts.push(`${tuneUp.priority} event “${tuneUp.title}” on ${tuneUp.date}: tune-up only — it does not replace the A-goal taper; keep the surrounding days easy.`);
  }
  const goalWeekIndex = controllingGoal?.date ? clamp(Math.floor(daysBetween(startDate, controllingGoal.date) / 7), 0, weeksCount - 1) : -1;

  /* ---- phase assignment ---- */
  const phases: Phase[] = new Array(weeksCount).fill('build');
  const isRecoveryWeek: boolean[] = new Array(weeksCount).fill(false);
  if (goalWeekIndex >= 0) {
    const weeksToGoal = goalWeekIndex + 1;
    let taper = weeksToGoal >= 6 ? 2 : 1;
    let peak = weeksToGoal >= 4 ? Math.max(1, Math.round(weeksToGoal * 0.15)) : 1;
    let base = weeksToGoal >= 4 ? Math.max(1, Math.floor(weeksToGoal * 0.4)) : 0;
    if (weeksToGoal <= 2) { base = 0; peak = Math.max(0, weeksToGoal - taper); }
    let build = weeksToGoal - base - peak - taper;
    if (build < 0) { base = Math.max(0, base + build); build = 0; }
    let idx = 0;
    for (let i = 0; i < base && idx < weeksCount; i += 1) phases[idx++] = 'base';
    for (let i = 0; i < build && idx < weeksCount; i += 1) phases[idx++] = 'build';
    for (let i = 0; i < peak && idx < weeksCount; i += 1) phases[idx++] = 'peak';
    for (let i = 0; i < taper && idx < weeksCount; i += 1) phases[idx++] = 'taper';
    while (idx < weeksCount) phases[idx++] = 'build';
  } else if (weeksCount >= 4) {
    const baseCount = weeksCount >= 8 ? Math.floor(weeksCount * 0.45) : Math.max(1, Math.floor(weeksCount / 2));
    for (let i = 0; i < weeksCount; i += 1) phases[i] = i < baseCount ? 'base' : 'build';
  } else {
    for (let i = 0; i < weeksCount; i += 1) phases[i] = 'base';
  }
  // 3:1 loading: every 4th week is recovery unless it's taper or goal week or 1-week plan.
  for (let i = 0; i < weeksCount; i += 1) {
    const weekNumber = i + 1;
    if (weekNumber % 4 === 0 && phases[i] !== 'taper' && i !== goalWeekIndex && weeksCount >= 4) {
      phases[i] = 'recovery';
      isRecoveryWeek[i] = true;
    }
  }

  /* ---- macro projection ---- */
  const macro: PlanWeek[] = [];
  let ctl = currentCtl;
  let prevLoad = currentCtl * 7;
  for (let i = 0; i < weeksCount; i += 1) {
    const phase = phases[i];
    const recovery = isRecoveryWeek[i];
    let step = ramp;
    let loadFactor = 1;
    if (recovery) { step = -2; loadFactor = 0.66; }
    else if (phase === 'taper') { step = i === weeksCount - 1 ? -2.5 : -0.8; loadFactor = i === weeksCount - 1 ? 0.62 : 0.82; }
    else if (phase === 'peak') { step = Math.min(ramp, 2.5); }
    else if (phase === 'base') { step = Math.min(ramp, 3.5); }
    const targetCtl = Math.max(10, ctl + step);
    const baseLoad = Math.max(120, targetCtl * 7 * loadFactor);
    const targetLoad = Math.round(recovery ? Math.min(prevLoad * 0.7, baseLoad) : baseLoad);
    prevLoad = targetLoad;
    ctl = targetCtl;
    const focus =
      phase === 'recovery' ? 'Absorb the load — easy movement and sleep are the priority'
      : phase === 'base' ? 'Aerobic base, cadence and durability'
      : phase === 'build' ? 'Threshold power and race-specific endurance'
      : phase === 'peak' ? 'Sharpen the top end — short, specific quality'
      : 'Taper: shed fatigue, keep the legs awake';
    const keyStimuli =
      phase === 'recovery' ? ['recovery', 'endurance']
      : phase === 'base' ? (primaryFamily === 'cycling' ? ['sweet_spot', 'long', 'endurance'] : ['tempo', 'long', 'endurance'])
      : phase === 'build' ? (primaryFamily === 'cycling' ? ['threshold', 'vo2', 'long'] : ['threshold', 'vo2', 'long'])
      : phase === 'peak' ? (primaryFamily === 'cycling' ? ['threshold', 'vo2', 'sprints'] : ['threshold', 'vo2'])
      : ['threshold', 'sprints'];
    macro.push({
      weekNumber: i + 1,
      startDate: addDays(startDate, i * 7),
      phase,
      focus,
      targetLoad,
      targetHours: Math.round((targetLoad / 55) * 10) / 10,
      targetCtl: Math.round(targetCtl * 10) / 10,
      isRecoveryWeek: recovery,
      keyStimuli,
      notes: i === goalWeekIndex && controllingGoal ? `Goal week: ${controllingGoal.title}` : recovery ? 'Recovery week (3:1 loading)' : '',
    });
  }

  /* ---- scheduling state ---- */
  const sessions: PlannedSessionDraft[] = [];
  const hardDates: string[] = [];
  const recentQuality: StimulusRecord[] = [];
  const lastLongDateBySport = new Map<string, string>();

  // Initialise hard dates from fixed sessions; count per week.
  const fixedHardByWeek: number[] = new Array(weeksCount).fill(0);
  for (const [date, items] of fixedByDate.entries()) {
    const weekIdx = clamp(Math.floor(daysBetween(startDate, date) / 7), 0, weeksCount - 1);
    for (const f of items) {
      if (f.intensity === 'hard') {
        fixedHardByWeek[weekIdx] += 1;
        hardDates.push(date);
      }
    }
  }
  for (let i = 0; i < weeksCount; i += 1) {
    if (fixedHardByWeek[i] > maxHardDays) alerts.push(`Week ${i + 1}: fixed hard sessions (${fixedHardByWeek[i]}) exceed max hard days (${maxHardDays}); consider easing one.`);
  }

  function dayIsAvailable(date: string): DayInfo | null {
    const weekday = weekdayMon0(date);
    const av = avail.get(weekday);
    if (!av || !av.available || av.maxMinutes < 20) return null;
    if (restDay >= 0 && weekday === restDay) return null;
    return { date, weekday, available: true, maxMinutes: av.maxMinutes, preferredTime: av.preferredTime };
  }

  function addSession(args: {
    date: string;
    templateId: string;
    sport: string;
    phase: Phase;
    keySession: boolean;
    maxMinutes: number;
    preferredMinutes: number;
    indoor: boolean;
    startTime?: string;
  }): PlannedSessionDraft | null {
    const variant = preferredVariantAtMost(args.templateId, args.maxMinutes, args.preferredMinutes);
    if (variant === null) return null;
    const rendered = renderWorkout({ templateId: args.templateId, durationMinutes: variant, indoor: args.indoor });
    const draft: PlannedSessionDraft = {
      date: args.date,
      startTime: args.startTime ?? (weekdayMon0(args.date) >= 5 ? '09:00' : '18:00'),
      sport: args.sport,
      family: rendered.family,
      templateId: rendered.templateId,
      variantMinutes: variant,
      indoor: rendered.indoor,
      title: rendered.title,
      purpose: rendered.purpose,
      cues: rendered.cues,
      why: rendered.why,
      successCriterion: rendered.successCriterion,
      description: rendered.description,
      steps: rendered.steps,
      durationMin: rendered.durationMin,
      expectedLoad: rendered.expectedLoad,
      primaryStimulus: rendered.primaryStimulus,
      keySession: args.keySession,
      phase: args.phase,
      weatherAdjusted: false,
    };
    sessions.push(draft);
    return draft;
  }

  function hardAllowed(date: string, weekIdx: number, weekHardCount: number): boolean {
    if (weekHardCount >= maxHardDays) return false;
    if (fixedHardByWeek[weekIdx] + weekHardCount >= maxHardDays && !hardDates.includes(date)) {
      // The caller tracks only app key sessions via weekHardCount; fixed hard sessions already in hardDates.
    }
    const prev = addDays(date, -1);
    const next = addDays(date, 1);
    return !hardDates.includes(prev) && !hardDates.includes(next);
  }

  /* ---- schedule week by week ---- */
  for (let w = 0; w < weeksCount; w += 1) {
    const weekNumber = w + 1;
    const phase = phases[w];
    const recovery = isRecoveryWeek[w];
    const weekDates = Array.from({ length: 7 }, (_, i) => addDays(startDate, w * 7 + i)).filter((d) => d >= startDate && d <= endDate);
    const occupied = new Set<string>();
    for (const d of weekDates) if (fixedByDate.has(d)) occupied.add(d);
    let appHardThisWeek = 0;
    const fixedHardThisWeek = fixedHardByWeek[w];
    const weekInBlock = Math.floor(w / 3);
    const primaryFamilyTemplates = primaryFamily;

    // Ensure one full rest day when availability marks all 7 days available and restDay is flexible (<0).
    let forcedRestDate: string | null = null;
    if (restDay < 0) {
      const candidates = weekDates
        .map((d) => ({ d, day: dayIsAvailable(d) }))
        .filter((x) => x.day && !fixedByDate.has(x.d) && !fixedByDate.has(addDays(x.d, 0)));
      const open = weekDates.filter((d) => dayIsAvailable(d) && !fixedByDate.has(d));
      if (open.length >= 7) {
        forcedRestDate = open.reduce((best, cur) => ((dayIsAvailable(cur)?.maxMinutes ?? 99) < (dayIsAvailable(best)?.maxMinutes ?? 99) ? cur : best), open[0]);
      }
    }

    const weekSlots = (): DayInfo[] =>
      weekDates
        .map(dayIsAvailable)
        .filter((d): d is DayInfo => Boolean(d) && !occupied.has((d as DayInfo).date) && (d as DayInfo).date !== forcedRestDate);

    // ----- 1) Long / endurance anchor for primary sport -----
    let longDate: string | null = null;
    if (!recovery) {
      const slots = weekSlots();
      const longCandidates = slots.filter((s) => s.maxMinutes >= (phase === 'taper' ? 45 : 60));
      if (longCandidates.length) {
        const longDay = longCandidates.reduce((best, cur) => {
          const score = (x: DayInfo) => x.maxMinutes + (x.weekday >= 5 ? 25 : 0) - (x.weekday === 0 ? 40 : 0);
          return score(cur) > score(best) ? cur : best;
        }, longCandidates[0]);
        let templateId: string | null = null;
        if (primaryFamilyTemplates === 'cycling') templateId = phase === 'taper' ? 'cycling_endurance' : 'cycling_long';
        else if (primaryFamilyTemplates === 'running') templateId = phase === 'taper' ? 'running_long' : 'running_long';
        else if (primaryFamilyTemplates === 'swimming') templateId = 'swimming_endurance';
        else if (primaryFamilyTemplates === 'rowing') templateId = 'rowing_steady';
        else if (primaryFamilyTemplates === 'generic') templateId = 'generic_long';
        if (templateId) {
          const preferred = phase === 'taper' ? 60 : recovery ? 40 : primaryFamilyTemplates === 'cycling' ? clamp(Math.round(macro[w].targetHours * 0.42 * 4) * 15, 90, 210) : 90;
          const indoor = indoorAccess && primaryFamilyTemplates === 'rowing' && longDay.weekday < 5;
          const created = addSession({ date: longDay.date, templateId, sport: primarySport, phase, keySession: !recovery, maxMinutes: longDay.maxMinutes, preferredMinutes: preferred, indoor, startTime: sessionStartTime(longDay, fixedByDate) });
          if (created) {
            occupied.add(longDay.date);
            longDate = longDay.date;
            lastLongDateBySport.set(primaryFamilyTemplates, longDay.date);
          }
        }
      }
    }

    // ----- 2) Quality / key sessions for primary sport -----
    if (!recovery && ['cycling', 'running', 'swimming', 'rowing'].includes(primaryFamilyTemplates)) {
      const remainingForKeys = weekSlots().length;
      const targetKeys = phase === 'taper' ? 1 : remainingForKeys >= 3 ? 2 : remainingForKeys >= 1 ? 1 : 0;
      for (let k = 0; k < targetKeys; k += 1) {
        const candidates = weekSlots()
          .filter((s) => !(longDate && s.date === longDate))
          .filter((s) => s.maxMinutes >= 35)
          .filter((s) => hardAllowed(s.date, w, fixedHardThisWeek + appHardThisWeek));
        if (!candidates.length) {
          if (k === 0 && !weekSlots().length) alerts.push(`Week ${weekNumber}: no free day for a key session — check availability and fixed sessions.`);
          break;
        }
        // Prefer Tue/Thu-like midweek days, avoid day before a long ride and avoid day after a hard fixed session.
        const scored = candidates.map((s) => {
          let score = 0;
          if (s.weekday === 1 || s.weekday === 3) score += 20;
          if (s.weekday === 2) score += 8;
          if (s.weekday === 4) score += 5;
          if (longDate) {
            const gap = daysBetween(s.date, longDate);
            if (gap === 1) score -= 25;
            if (gap === 2) score -= 6;
            if (gap === -1) score -= 8;
          }
          if (k === 1) {
            // second key: spread out from first key dates
            const firstKey = sessions.find((x) => x.keySession && x.date >= addDays(startDate, w * 7) && x.date <= addDays(startDate, w * 7 + 6) && x.primaryStimulus !== 'long' && x.family === primaryFamilyTemplates);
            if (firstKey) {
              const gap = Math.abs(daysBetween(firstKey.date, s.date));
              score += gap >= 2 ? 12 : -10;
            }
          }
          return { s, score };
        }).sort((a, b) => b.score - a.score);
        const chosen = scored[0].s;
        const stimuli = qualityStimuliFor(primaryFamilyTemplates, phase, weekInBlock);
        let picked: { templateId: string; stimulus: string } | null = null;
        for (const stimulus of stimuli) {
          const templateId = qualityTemplate(primaryFamilyTemplates, stimulus);
          if (!templateId) continue;
          const guard = checkVarietyGuard(recentQuality, { date: chosen.date, stimulus, sport: primarySport });
          if (!guard.allowed) continue;
          picked = { templateId, stimulus };
          break;
        }
        if (!picked) {
          // Fallback: allow a straightforward endurance-ish quality only if variety blocked everything (e.g. very long plans).
          const fallbackStimulus = stimuli[0];
          const templateId = fallbackStimulus ? qualityTemplate(primaryFamilyTemplates, fallbackStimulus) : null;
          if (templateId && fallbackStimulus) picked = { templateId, stimulus: fallbackStimulus };
        }
        if (!picked) continue;
        const preferred = phase === 'taper' ? 45 : phase === 'base' ? 60 : 60;
        const indoor = Boolean(indoorAccess) && chosen.weekday < 5 && (primaryFamilyTemplates === 'cycling' || primaryFamilyTemplates === 'rowing') && chosen.maxMinutes <= 90;
        const created = addSession({ date: chosen.date, templateId: picked.templateId, sport: primarySport, phase, keySession: true, maxMinutes: chosen.maxMinutes, preferredMinutes: preferred, indoor, startTime: sessionStartTime(chosen, fixedByDate) });
        if (created) {
          occupied.add(chosen.date);
          hardDates.push(chosen.date);
          appHardThisWeek += 1;
          recentQuality.push({ date: chosen.date, stimulus: picked.stimulus, sport: primarySport });
        }
      }
    }

    // ----- 3) Supporting sessions (primary + other enabled sports) -----
    const secondarySports = enabledSports.filter((s) => s !== primarySport);
    const weekSessions = () => sessions.filter((s) => s.date >= weekDates[0] && s.date <= weekDates[weekDates.length - 1]);
    const maxSessionsThisWeek = recovery ? 3 : 7; // overall cap including fixed days; ensures recovery weeks are lighter.
    // Reserve at least one true rest day if flexible and still all days occupied.
    let freeSlots = weekSlots().sort((a, b) => (a.weekday >= 5 ? 1 : 0) - (b.weekday >= 5 ? 1 : 0) || a.weekday - b.weekday);
    if (restDay < 0 && forcedRestDate === null && freeSlots.length) {
      // If fixed sessions fill all other days, leave the lowest-budget free day empty.
      const occupiedDays = new Set([...occupied].filter((d) => d >= weekDates[0] && d <= weekDates[weekDates.length - 1]));
      if (occupiedDays.size >= 6) {
        const restPick = freeSlots.reduce((best, cur) => (cur.maxMinutes < best.maxMinutes ? cur : best), freeSlots[0]);
        freeSlots = freeSlots.filter((s) => s.date !== restPick.date);
        forcedRestDate = restPick.date;
      }
    }

    // Decide desired support templates in priority order.
    const supportPlan: Array<{ sport: string; family: SportFamily; templateId: string; preferred: number; indoor?: boolean }> = [];
    const totalFixedSessions = weekDates.reduce((acc, d) => acc + (fixedByDate.get(d)?.length ?? 0), 0);
    const targetTotalSessions = recovery ? Math.min(4, Math.max(2, 2 + totalFixedSessions)) : 7 - (restDay >= 0 ? 1 : 1);
    let plannedCount = totalFixedSessions + weekSessions().length;

    // Secondary sports first get a small allocation (max 2 per week total for all secondary sports).
    if (!recovery && plannedCount < maxSessionsThisWeek) {
      let secondaryAdded = 0;
      for (const sport of secondarySports) {
        if (secondaryAdded >= 2 || plannedCount >= targetTotalSessions) break;
        const fam = sportFamilyFor(sport);
        let templateId: string | null = null;
        let preferred = 40;
        if (fam === 'running') { templateId = 'running_easy'; preferred = freeSlots[0]?.maxMinutes && freeSlots[0].maxMinutes <= 40 ? 30 : 40; }
        else if (fam === 'swimming') { templateId = (weekNumber + secondaryAdded) % 2 === 0 ? 'swimming_endurance' : 'swimming_technique'; preferred = 45; }
        else if (fam === 'rowing') { templateId = 'rowing_steady'; preferred = 45; }
        else if (fam === 'cycling') { templateId = 'cycling_endurance'; preferred = 60; }
        else if (fam === 'strength') { templateId = (weekNumber + secondaryAdded) % 2 === 0 ? 'strength_cycling_a' : 'strength_cycling_b'; preferred = 45; }
        else if (fam === 'generic') { templateId = 'generic_easy'; preferred = 45; }
        if (!templateId) continue;
        // Choose a free slot with enough time.
        const slotIdx = freeSlots.findIndex((s) => (preferredVariantAtMost(templateId!, s.maxMinutes, preferred) ?? null) !== null);
        if (slotIdx < 0) continue;
        const slot = freeSlots[slotIdx];
        // Strength should not sit directly next to fixed hard sessions if avoidable; keep simple: skip strength if adjacent day has hard.
        if (fam === 'strength' && (hardDates.includes(addDays(slot.date, -1)) && hardDates.includes(addDays(slot.date, 1)))) continue;
        const created = addSession({ date: slot.date, templateId, sport, phase, keySession: false, maxMinutes: slot.maxMinutes, preferredMinutes: preferred, indoor: fam === 'strength' || (fam === 'rowing') || Boolean(indoorAccess && fam === 'cycling' && slot.weekday < 5), startTime: sessionStartTime(slot, fixedByDate) });
        if (created) {
          occupied.add(slot.date);
          freeSlots.splice(slotIdx, 1);
          secondaryAdded += 1;
          plannedCount += 1;
        }
      }
    }

    // Primary sport support volume.
    let primarySupportIndex = 0;
    const strengthPrimaryCount = weekSessions().filter((s) => s.family === 'strength').length;
    let primaryStrengthAdded = strengthPrimaryCount;
    while (freeSlots.length && plannedCount < targetTotalSessions) {
      const slot = freeSlots.shift()!;
      if (restDay < 0 && forcedRestDate === null) {
        // We'll guarantee a rest day below after scheduling; flexible mode handled by keeping session count <= 6.
        if (plannedCount >= 6) { forcedRestDate = slot.date; continue; }
      }
      let templateId: string | null = null;
      let preferred = 60;
      let indoor = false;
      let key = false;
      const dayAfterHard = hardDates.includes(addDays(slot.date, -1));
      if (primaryFamilyTemplates === 'cycling') {
        if (recovery) { templateId = primarySupportIndex % 2 === 0 ? 'cycling_recovery' : 'cycling_endurance'; preferred = templateId === 'cycling_recovery' ? 30 : 40; }
        else if (phase === 'taper') { templateId = primarySupportIndex % 2 === 0 ? 'cycling_recovery' : 'cycling_endurance'; preferred = 40; }
        else if (dayAfterHard && primarySupportIndex === 0) { templateId = 'cycling_recovery'; preferred = 30; }
        else if (primarySupportIndex % 3 === 1 && slot.maxMinutes >= 60 && weekNumber % 2 === 0) { templateId = 'cycling_endurance'; preferred = Math.min(75, slot.maxMinutes); }
        else { templateId = primarySupportIndex % 2 === 0 ? 'cycling_endurance' : 'cycling_recovery'; preferred = templateId === 'cycling_endurance' ? 60 : 30; }
        indoor = Boolean(indoorAccess) && slot.weekday < 5 && slot.maxMinutes <= 75;
      } else if (primaryFamilyTemplates === 'running') {
        templateId = primarySupportIndex === 0 && !recovery && !dayAfterHard ? 'running_strides' : 'running_easy';
        preferred = recovery ? 30 : 40;
      } else if (primaryFamilyTemplates === 'swimming') {
        templateId = primarySupportIndex % 2 === 0 ? 'swimming_endurance' : 'swimming_technique';
        preferred = 45;
      } else if (primaryFamilyTemplates === 'rowing') {
        templateId = 'rowing_steady';
        preferred = 45;
        indoor = Boolean(indoorAccess) && slot.weekday < 5;
      } else if (primaryFamilyTemplates === 'strength') {
        if (primaryStrengthAdded >= 2 && !recovery) { templateId = 'strength_core_durability'; preferred = 25; }
        else { templateId = primaryStrengthAdded % 2 === 0 ? 'strength_cycling_a' : 'strength_cycling_b'; preferred = 45; }
        indoor = true;
        primaryStrengthAdded += 1;
      } else if (primaryFamilyTemplates === 'generic') {
        templateId = recovery ? 'generic_easy' : (slot.weekday >= 5 ? 'generic_long' : 'generic_moderate');
        preferred = recovery ? 30 : templateId === 'generic_long' ? 90 : 45;
      }
      if (!templateId) continue;
      if (primaryFamilyTemplates === 'strength' && hardDates.includes(addDays(slot.date, 1)) && hardDates.includes(addDays(slot.date, -1))) continue;
      // In recovery weeks only easy/recovery/technique/steady templates should be used; above choices respect that.
      const created = addSession({ date: slot.date, templateId, sport: primarySport, phase, keySession: key, maxMinutes: slot.maxMinutes, preferredMinutes: preferred, indoor, startTime: sessionStartTime(slot, fixedByDate) });
      if (created) {
        occupied.add(slot.date);
        primarySupportIndex += 1;
        plannedCount += 1;
      } else {
        // No variant fits this slot; try the next one.
      }
    }
  }

  sessions.sort((a, b) => (a.date === b.date ? (a.startTime ?? '').localeCompare(b.startTime ?? '') : a.date.localeCompare(b.date)));

  // Final guard: absolutely nothing beyond the (<=16-week) end date.
  const safeSessions = sessions.filter((s) => s.date >= startDate && s.date <= endDate);
  if (!safeSessions.length) alerts.push('No sessions could be scheduled — check availability and rest-day settings.');
  if (macro.some((m) => m.isRecoveryWeek) === false && weeksCount >= 4) alerts.push('No recovery week scheduled because the block is shorter than 4 weeks or ends in a taper.');
  if (!selectedFamilies.has(primaryFamily)) alerts.push('Primary sport was added to enabled sports automatically.');

  return { startDate, endDate, weeks: macro, sessions: safeSessions, alerts };
}
