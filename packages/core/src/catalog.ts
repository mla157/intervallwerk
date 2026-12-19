import type {
  Phase,
  RenderStep,
  RenderWorkoutOptions,
  RenderedWorkout,
  SportFamily,
  WorkoutTemplate,
} from './types';

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function fmtDur(min: number): string {
  const total = Math.max(1, Math.round(min * 60));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  let out = '';
  if (h) out += `${h}h`;
  if (m) out += `${m}m`;
  if (s) out += `${s}s`;
  return out || '1s';
}

/** Scale percentage (power/pace) targets, but never HR/LTHR/MMP/absolute targets. */
export function applyWeatherFactor(target: string, factor?: number): string {
  if (!factor || factor >= 0.999) return target;
  const f = Math.max(0.8, Math.min(1, factor));
  return target.replace(/(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?%/g, (match, a: string, b: string | undefined, offset: number, whole: string) => {
    const after = whole.slice(offset + match.length, offset + match.length + 8);
    if (/^\s*(HR|LTHR|bpm)\b/i.test(after)) return match;
    if (/\bMMP\b/i.test(whole)) return match;
    const lo = Math.round(Number(a) * f);
    if (b === undefined) return `${lo}%`;
    const hi = Math.max(lo, Math.round(Number(b) * f));
    return `${lo}-${hi}%`;
  });
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

interface StepSpec {
  durationMin?: number;
  target?: string;
  label?: string;
  text?: string;
}

interface SectionSpec {
  name: string;
  repeats?: number;
  steps: StepSpec[];
}

interface Built {
  title: string;
  sections: SectionSpec[];
  cues: string[];
  purpose: string;
  why: string;
  successCriterion: string;
  primaryStimulus: string;
  loadKind: 'tss' | 'perHour';
  loadValue: number;
  titleSuffix?: string;
}

interface TemplateDef extends WorkoutTemplate {
  build(variant: number, indoor: boolean): Built;
}

const S = (durationMin: number, target: string, label?: string): StepSpec => ({ durationMin, target, label });
const T = (text: string): StepSpec => ({ text });
const sec = (name: string, steps: StepSpec[], repeats?: number): SectionSpec => ({ name, steps, repeats });

function totalMinutes(sections: SectionSpec[]): number {
  let total = 0;
  for (const s of sections) {
    const sm = s.steps.reduce((acc, st) => acc + (st.durationMin ?? 0), 0);
    total += sm * (s.repeats ?? 1);
  }
  return total;
}

/** Variable-length repeated intervals that fill a budget and return leftover to cooldown. */
function variableIntervals(args: {
  variant: number;
  warmTarget: string;
  warmMin: number;
  coolTarget: string;
  coolMin: number;
  restMin: number;
  restTarget: string;
  workTarget: string;
  targetWork: number;
  minReps: number;
  maxReps: number;
  maxWork: number;
  sectionName?: string;
  remainderTarget?: string;
}): SectionSpec[] {
  const dur = args.variant;
  const warm = Math.min(args.warmMin, Math.max(5, Math.round(dur * 0.2)));
  const coolBase = Math.min(args.coolMin, Math.max(4, Math.round(dur * 0.12)));
  const budget = Math.max(args.targetWork + args.restMin, dur - warm - coolBase);
  let reps = clamp(Math.round(budget / (args.targetWork + args.restMin)), args.minReps, args.maxReps);
  let work = clamp(Math.floor(budget / reps - args.restMin), 1, args.maxWork);
  let used = reps * (work + args.restMin);
  while (used > budget && reps > 1) {
    reps -= 1;
    work = clamp(Math.floor(budget / reps - args.restMin), 1, args.maxWork);
    used = reps * (work + args.restMin);
  }
  // If work collapsed to 1 and still too long, trim rest so it fits.
  let rest = args.restMin;
  if (used > budget && rest > 1) {
    rest = Math.max(1, rest - (used - budget));
    used = reps * (work + rest);
  }
  const remainder = Math.max(0, budget - used);
  const cool = coolBase + remainder;
  const sections: SectionSpec[] = [
    sec('Warmup', [S(warm, args.warmTarget)]),
    sec(args.sectionName ?? 'Main Set', [S(work, args.workTarget), S(rest, args.restTarget)], reps),
    sec('Cooldown', [S(cool, args.coolTarget)]),
  ];
  const total = totalMinutes(sections);
  if (total < dur) sections[sections.length - 1].steps[0].durationMin = (sections[sections.length - 1].steps[0].durationMin ?? 0) + (dur - total);
  return sections;
}

/** Equal-length short intervals filling the main budget; leftover goes to cooldown. */
function fixedIntervals(args: {
  variant: number;
  warmTarget: string;
  warmMin: number;
  coolTarget: string;
  coolMin: number;
  workMin: number;
  restMin: number;
  workTarget: string;
  restTarget: string;
  minReps: number;
  maxReps: number;
  sectionName?: string;
}): SectionSpec[] {
  const warm = Math.min(args.warmMin, Math.max(5, Math.round(args.variant * 0.2)));
  const coolBase = Math.min(args.coolMin, Math.max(4, Math.round(args.variant * 0.12)));
  const budget = Math.max(args.workMin + args.restMin, args.variant - warm - coolBase);
  const unit = args.workMin + args.restMin;
  const reps = clamp(Math.floor(budget / unit), args.minReps, args.maxReps);
  const used = reps * unit;
  const remainder = Math.max(0, budget - used);
  const sections: SectionSpec[] = [
    sec('Warmup', [S(warm, args.warmTarget)]),
    sec(args.sectionName ?? 'Main Set', [S(args.workMin, args.workTarget), S(args.restMin, args.restTarget)], reps),
    sec('Cooldown', [S(coolBase + remainder, args.coolTarget)]),
  ];
  const total = totalMinutes(sections);
  if (total < args.variant) sections[sections.length - 1].steps[0].durationMin = (sections[sections.length - 1].steps[0].durationMin ?? 0) + (args.variant - total);
  return sections;
}

function steady(args: {
  variant: number;
  warmMin: number;
  coolMin: number;
  warmTarget: string;
  mainTarget: string;
  coolTarget: string;
  mainLabel?: string;
  splitEvery?: number;
}): SectionSpec[] {
  const warm = Math.min(args.warmMin, Math.max(3, Math.round(args.variant * 0.15)));
  const cool = Math.min(args.coolMin, Math.max(3, Math.round(args.variant * 0.1)));
  const main = Math.max(5, args.variant - warm - cool);
  return [
    sec('Warmup', [S(warm, args.warmTarget)]),
    sec('Main Set', [S(main, args.mainTarget, args.mainLabel)]),
    sec('Cooldown', [S(cool, args.coolTarget)]),
  ];
}

/* -------------------------------------------------------------------------- */
/*  Template catalog                                                           */
/* -------------------------------------------------------------------------- */

const ALL_PHASES: Phase[] = ['base', 'build', 'peak', 'taper', 'recovery'];

function def(t: TemplateDef): TemplateDef {
  return t;
}

const TEMPLATES: TemplateDef[] = [
  /* ------------------------------ CYCLING ------------------------------ */
  def({
    id: 'cycling_recovery', family: 'cycling', name: 'Recovery Spin', primaryStimulus: 'recovery', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [20, 30, 45, 60], indoorSupported: true,
    purpose: 'Flush the legs with easy spinning and low systemic load.',
    cues: ['Keep cadence light and smooth (85–95 rpm).', 'If legs feel worse after 10 minutes, stop and rest.', 'Stay in Z1 — this is recovery, not fitness.'],
    why: 'Easy blood flow supports recovery between key sessions without adding meaningful fatigue.',
    successCriterion: 'Conversational breathing, RPE ≤ 3, no power chasing.',
    build: (v) => ({
      title: 'Recovery Spin', sections: steady({ variant: v, warmMin: 5, coolMin: 5, warmTarget: '45-50% 90rpm', mainTarget: '48-55% 90rpm', mainLabel: 'Easy spin', coolTarget: '45-50% 85rpm' }),
      cues: ['Keep cadence light and smooth (85–95 rpm).', 'If legs feel worse after 10 minutes, stop and rest.', 'Stay in Z1 — this is recovery, not fitness.'],
      purpose: 'Flush the legs with easy spinning and low systemic load.', why: 'Easy blood flow supports recovery between key sessions without adding meaningful fatigue.',
      successCriterion: 'Conversational breathing, RPE ≤ 3, no power chasing.', primaryStimulus: 'recovery', loadKind: 'tss', loadValue: 0.52,
    }),
  }),
  def({
    id: 'cycling_endurance', family: 'cycling', name: 'Endurance Ride', primaryStimulus: 'endurance', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60, 75, 90, 120, 150, 180], indoorSupported: true,
    purpose: 'Build aerobic durability with steady Zone 2 riding.',
    cues: ['Settle into Z2 and let power drift only slightly on rolling terrain.', 'Hold 88–94 rpm; use easy gears on climbs.', 'You should be able to speak in full sentences.'],
    why: 'Aerobic volume raises mitochondrial and capillary density and is the base for every hard session.',
    successCriterion: 'Steady Z2, smooth cadence, no surges above threshold.',
    build: (v, indoor) => ({
      title: indoor ? 'Endurance Ride — Indoor' : 'Endurance Ride',
      sections: steady({ variant: v, warmMin: 8, coolMin: 5, warmTarget: 'ramp 50-68%', mainTarget: '62-72% 88-94rpm', coolTarget: '55% 85rpm' }),
      cues: indoor
        ? ['Use ERG mode or hold steady Z2; keep cadence 88–94 rpm.', 'Stand for 30s every 15–20 min to relieve saddle pressure.', 'No sprinting or chasing leaderboards — stay disciplined.']
        : ['Settle into Z2 and let power drift only slightly on rolling terrain.', 'Hold 88–94 rpm; use easy gears on climbs.', 'You should be able to speak in full sentences.'],
      purpose: 'Build aerobic durability with steady Zone 2 riding.', why: 'Aerobic volume raises mitochondrial and capillary density and is the base for every hard session.',
      successCriterion: 'Steady Z2, smooth cadence, no surges above threshold.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.66,
    }),
  }),
  def({
    id: 'cycling_long', family: 'cycling', name: 'Long Endurance Ride', primaryStimulus: 'long', keyEligible: true,
    phases: ['base', 'build', 'peak'], variantsMinutes: [90, 120, 150, 180, 210, 240], indoorSupported: true,
    purpose: 'Extend aerobic endurance and fatigue resistance with a long Z2 ride.',
    cues: ['Start easier than feels necessary and keep the first hour controlled.', 'Fuel early: 50–70 g carbs/hour for rides over 2 h.', 'Keep the last hour steady — no hero efforts.'],
    why: 'Long rides develop fat oxidation, muscular endurance and durability for long sportives and races.',
    successCriterion: 'Even pacing, strong finish, no late Z3+ surges.',
    build: (v, indoor) => {
      const warm = Math.min(12, Math.max(6, Math.round(v * 0.1)));
      const coolBase = 7;
      const float = 5;
      const mainBudget = Math.max(20, v - warm - coolBase - 2 * float);
      const half = Math.floor(mainBudget / 2);
      const remainder = Math.max(0, mainBudget - 2 * half);
      const sections: SectionSpec[] = [
        sec('Warmup', [S(warm, 'ramp 50-68%')]),
        sec('Main Set', [S(half, '65-72% 86-92rpm'), S(float, '58-62% 90rpm')], 2),
        sec('Cooldown', [S(coolBase + remainder, 'ramp 62-50%')]),
      ];
      return {
        title: indoor ? 'Long Endurance Ride — Indoor' : 'Long Endurance Ride',
        sections,
        cues: indoor
          ? ['Indoor long ride: plan entertainment and fuel like outdoors.', 'Stand every 15–20 min and keep cadence 86–92 rpm.', 'Hold Z2; no Zwift KOM chasing.']
          : ['Start easier than feels necessary and keep the first hour controlled.', 'Fuel early: 50–70 g carbs/hour for rides over 2 h.', 'Keep the last hour steady — no hero efforts.'],
        purpose: 'Extend aerobic endurance and fatigue resistance with a long Z2 ride.',
        why: 'Long rides develop fat oxidation, muscular endurance and durability for long sportives and races.',
        successCriterion: 'Even pacing, strong finish, no late Z3+ surges.', primaryStimulus: 'long', loadKind: 'tss', loadValue: 0.68,
      };
    },
  }),
  def({
    id: 'cycling_tempo', family: 'cycling', name: 'Tempo Blocks', primaryStimulus: 'tempo', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [45, 60, 75, 90], indoorSupported: true,
    purpose: 'Build aerobic power at sustained tempo intensity.',
    cues: ['Aim for smooth, metronomic efforts — no surging at the start.', 'Cadence 85–95 rpm; stay seated.', 'Breathing is deep but still controlled.'],
    why: 'Tempo work improves aerobic efficiency and muscular endurance at a sustainable cost.',
    successCriterion: 'All reps within 80–85% FTP, final rep as strong as the first.',
    build: (v, indoor) => ({
      title: indoor ? 'Tempo Blocks — Indoor' : 'Tempo Blocks',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-68%', warmMin: 10, coolTarget: '55%', coolMin: 6, restMin: 3, restTarget: '55% 88rpm', workTarget: '80-85% 88-94rpm', targetWork: 10, minReps: 2, maxReps: 4, maxWork: 15 }),
      cues: ['Aim for smooth, metronomic efforts — no surging at the start.', 'Cadence 85–95 rpm; stay seated.', 'Breathing is deep but still controlled.'],
      purpose: 'Build aerobic power at sustained tempo intensity.', why: 'Tempo work improves aerobic efficiency and muscular endurance at a sustainable cost.',
      successCriterion: 'All reps within 80–85% FTP, final rep as strong as the first.', primaryStimulus: 'tempo', loadKind: 'tss', loadValue: 0.82,
    }),
  }),
  def({
    id: 'cycling_sweet_spot', family: 'cycling', name: 'Sweet Spot', primaryStimulus: 'sweet_spot', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [45, 60, 75, 90, 105, 120], indoorSupported: true,
    purpose: 'Build threshold power with high-value sub-threshold blocks.',
    cues: ['Hold 88–93% FTP — hard but repeatable, not a time trial.', 'Cadence 85–95 rpm, stay seated for every rep.', 'If power fades >5% in the last rep, start slightly easier next time.'],
    why: 'Sweet-spot training delivers a strong aerobic stimulus with less recovery cost than threshold work.',
    successCriterion: 'All reps completed within range, steady cadence, no bail-outs.',
    build: (v, indoor) => ({
      title: indoor ? 'Sweet Spot — Indoor' : 'Sweet Spot',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-70%', warmMin: 12, coolTarget: 'ramp 62-50%', coolMin: 6, restMin: 4, restTarget: '55% 88rpm', workTarget: '88-93% 85-95rpm', targetWork: 12, minReps: 2, maxReps: 4, maxWork: 20 }),
      cues: ['Hold 88–93% FTP — hard but repeatable, not a time trial.', 'Cadence 85–95 rpm, stay seated for every rep.', 'If power fades >5% in the last rep, start slightly easier next time.'],
      purpose: 'Build threshold power with high-value sub-threshold blocks.', why: 'Sweet-spot training delivers a strong aerobic stimulus with less recovery cost than threshold work.',
      successCriterion: 'All reps completed within range, steady cadence, no bail-outs.', primaryStimulus: 'sweet_spot', loadKind: 'tss', loadValue: 0.88,
    }),
  }),
  def({
    id: 'cycling_threshold', family: 'cycling', name: 'Threshold Intervals', primaryStimulus: 'threshold', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [45, 60, 75, 90, 105, 120], indoorSupported: true,
    purpose: 'Raise sustainable FTP with controlled efforts around threshold.',
    cues: ['Target 95–102% FTP: controlled, not an all-out effort.', 'Keep cadence 85–95 rpm and stay seated.', 'Finish each rep feeling you could hold it for one more minute.'],
    why: 'Time near threshold is the most direct driver of FTP and race pace.',
    successCriterion: 'All reps within range, even power across reps, RPE ~8/10 by the last rep.',
    build: (v, indoor) => ({
      title: indoor ? 'Threshold Intervals — Indoor' : 'Threshold Intervals',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-70%', warmMin: 12, coolTarget: 'ramp 62-50%', coolMin: 8, restMin: 3, restTarget: '50-55% 88rpm', workTarget: '95-102% 85-95rpm', targetWork: 8, minReps: 3, maxReps: 5, maxWork: 15 }),
      cues: ['Target 95–102% FTP: controlled, not an all-out effort.', 'Keep cadence 85–95 rpm and stay seated.', 'Finish each rep feeling you could hold it for one more minute.'],
      purpose: 'Raise sustainable FTP with controlled efforts around threshold.', why: 'Time near threshold is the most direct driver of FTP and race pace.',
      successCriterion: 'All reps within range, even power across reps, RPE ~8/10 by the last rep.', primaryStimulus: 'threshold', loadKind: 'tss', loadValue: 0.95,
    }),
  }),
  def({
    id: 'cycling_vo2', family: 'cycling', name: 'VO2max Intervals', primaryStimulus: 'vo2', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [45, 60, 75, 90], indoorSupported: true,
    purpose: 'Increase aerobic ceiling with short, hard VO2max efforts.',
    cues: ['Aim for 110–118% FTP and a breathing rate you can sustain for the rep only.', 'Cadence 95–105 rpm; stay seated except the final 10 seconds if needed.', 'If you cannot complete the target reps, stop after the current rep — quality over quantity.'],
    why: 'Time accumulated near VO2max improves stroke volume and the ceiling for threshold power.',
    successCriterion: '4–6 reps completed within range, minimal power drop-off.',
    build: (v, indoor) => ({
      title: indoor ? 'VO2max Intervals — Indoor' : 'VO2max Intervals',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-72%', warmMin: 14, coolTarget: 'ramp 60-50%', coolMin: 8, restMin: 4, restTarget: '50% 85rpm', workTarget: '110-118% 95-105rpm', targetWork: 4, minReps: 4, maxReps: 6, maxWork: 5 }),
      cues: ['Aim for 110–118% FTP and a breathing rate you can sustain for the rep only.', 'Cadence 95–105 rpm; stay seated except the final 10 seconds if needed.', 'If you cannot complete the target reps, stop after the current rep — quality over quantity.'],
      purpose: 'Increase aerobic ceiling with short, hard VO2max efforts.', why: 'Time accumulated near VO2max improves stroke volume and the ceiling for threshold power.',
      successCriterion: '4–6 reps completed within range, minimal power drop-off.', primaryStimulus: 'vo2', loadKind: 'tss', loadValue: 1.05,
    }),
  }),
  def({
    id: 'cycling_anaerobic', family: 'cycling', name: 'Anaerobic Efforts', primaryStimulus: 'anaerobic', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [45, 60, 75], indoorSupported: true,
    purpose: 'Sharpen anaerobic capacity and surge repeatability.',
    cues: ['Each effort is short and hard: 125–140% FTP, smooth start.', 'Full recovery between reps — spin easy in Z1.', 'Stop the set if power drops below 120% for two reps in a row.'],
    why: 'Short anaerobic repeats improve your ability to follow surges and close gaps.',
    successCriterion: 'Consistent peak power across reps with clean technique.',
    build: (v, indoor) => ({
      title: indoor ? 'Anaerobic Efforts — Indoor' : 'Anaerobic Efforts',
      sections: fixedIntervals({ variant: v, warmTarget: 'ramp 50-72%', warmMin: 14, coolTarget: 'ramp 60-50%', coolMin: 8, workMin: 1, restMin: 3, workTarget: '125-140% 100rpm', restTarget: '50% 80rpm', minReps: 4, maxReps: 10 }),
      cues: ['Each effort is short and hard: 125–140% FTP, smooth start.', 'Full recovery between reps — spin easy in Z1.', 'Stop the set if power drops below 120% for two reps in a row.'],
      purpose: 'Sharpen anaerobic capacity and surge repeatability.', why: 'Short anaerobic repeats improve your ability to follow surges and close gaps.',
      successCriterion: 'Consistent peak power across reps with clean technique.', primaryStimulus: 'anaerobic', loadKind: 'tss', loadValue: 1.02,
    }),
  }),
  def({
    id: 'cycling_sprints', family: 'cycling', name: 'Sprint Repeats', primaryStimulus: 'sprints', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [45, 60], indoorSupported: true,
    purpose: 'Develop neuromuscular power and sprint technique.',
    cues: ['Start each sprint in a moderate gear, stand and accelerate smoothly.', '20 seconds all-out, then spin easy for ~3 minutes.', 'Focus on bike control and a straight line outdoors.'],
    why: 'Short maximal sprints recruit fast-twitch fibres without adding much fatigue.',
    successCriterion: 'Every sprint feels fast and safe; no decline in technique.',
    build: (v, indoor) => ({
      title: indoor ? 'Sprint Repeats — Indoor' : 'Sprint Repeats',
      sections: fixedIntervals({ variant: v, warmTarget: 'ramp 50-72%', warmMin: 15, coolTarget: 'ramp 60-50%', coolMin: 8, workMin: 0.3333, restMin: 3.6667, workTarget: '150-180% 100rpm', restTarget: '50% 85rpm', minReps: 4, maxReps: 8 }),
      cues: ['Start each sprint in a moderate gear, stand and accelerate smoothly.', '20 seconds all-out, then spin easy for ~3 minutes.', 'Focus on bike control and a straight line outdoors.'],
      purpose: 'Develop neuromuscular power and sprint technique.', why: 'Short maximal sprints recruit fast-twitch fibres without adding much fatigue.',
      successCriterion: 'Every sprint feels fast and safe; no decline in technique.', primaryStimulus: 'sprints', loadKind: 'tss', loadValue: 0.95,
    }),
  }),
  def({
    id: 'cycling_torque', family: 'cycling', name: 'Low-Cadence Torque', primaryStimulus: 'torque', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [45, 60, 75], indoorSupported: true,
    purpose: 'Build muscular strength-endurance with low-cadence tempo efforts.',
    cues: ['Stay seated and smooth: 50–60 rpm, no rocking shoulders.', 'Keep power controlled at 80–88% FTP; this is not a max-effort grind.', 'If knees feel irritated, raise cadence to 70 rpm or stop.'],
    why: 'Low-cadence work increases force production and muscular endurance on climbs.',
    successCriterion: 'Smooth pedal stroke and no knee discomfort across all reps.',
    build: (v, indoor) => ({
      title: indoor ? 'Low-Cadence Torque — Indoor' : 'Low-Cadence Torque',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-70%', warmMin: 12, coolTarget: 'ramp 60-50%', coolMin: 6, restMin: 2, restTarget: '55% 90rpm', workTarget: '80-88% 50-60rpm', targetWork: 6, minReps: 3, maxReps: 5, maxWork: 10 }),
      cues: ['Stay seated and smooth: 50–60 rpm, no rocking shoulders.', 'Keep power controlled at 80–88% FTP; this is not a max-effort grind.', 'If knees feel irritated, raise cadence to 70 rpm or stop.'],
      purpose: 'Build muscular strength-endurance with low-cadence tempo efforts.', why: 'Low-cadence work increases force production and muscular endurance on climbs.',
      successCriterion: 'Smooth pedal stroke and no knee discomfort across all reps.', primaryStimulus: 'torque', loadKind: 'tss', loadValue: 0.85,
    }),
  }),

  /* ------------------------------ RUNNING ------------------------------ */
  def({
    id: 'running_easy', family: 'running', name: 'Easy Aerobic Run', primaryStimulus: 'endurance', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [20, 30, 45, 60, 75], indoorSupported: true,
    purpose: 'Build aerobic base with relaxed, conversational running.',
    cues: ['Keep it genuinely easy: full sentences out loud.', 'Quick, light cadence ~170–180 spm; shorten stride if needed.', 'If pace drifts faster than Z2, slow down.'],
    why: 'Easy running builds aerobic volume and tendon resilience with low recovery cost.',
    successCriterion: 'Conversational effort for the full run, even pace, no breathing distress.',
    build: (v, indoor) => ({
      title: indoor ? 'Easy Aerobic Run — Treadmill' : 'Easy Aerobic Run',
      sections: steady({ variant: v, warmMin: 4, coolMin: 4, warmTarget: 'Z1-Z2 Pace', mainTarget: 'Z2 Pace', coolTarget: 'Z1 Pace' }),
      cues: ['Keep it genuinely easy: full sentences out loud.', 'Quick, light cadence ~170–180 spm; shorten stride if needed.', 'If pace drifts faster than Z2, slow down.'],
      purpose: 'Build aerobic base with relaxed, conversational running.', why: 'Easy running builds aerobic volume and tendon resilience with low recovery cost.',
      successCriterion: 'Conversational effort for the full run, even pace, no breathing distress.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.65,
    }),
  }),
  def({
    id: 'running_long', family: 'running', name: 'Long Aerobic Run', primaryStimulus: 'long', keyEligible: true,
    phases: ['base', 'build', 'peak'], variantsMinutes: [45, 60, 75, 90, 120, 150], indoorSupported: true,
    purpose: 'Extend running endurance with a controlled long Z2 run.',
    cues: ['Start easy and keep effort conversational for at least the first half.', 'Take fluids/energy every 30–40 min on runs over 75 min.', 'Finish with steady form and a slight negative split if comfortable.'],
    why: 'Long runs improve fat oxidation, muscular endurance and late-race form.',
    successCriterion: 'Consistent effort, steady cadence, strong form in the final 10 minutes.',
    build: (v, indoor) => ({
      title: indoor ? 'Long Aerobic Run — Treadmill' : 'Long Aerobic Run',
      sections: steady({ variant: v, warmMin: 8, coolMin: 5, warmTarget: 'Z1-Z2 Pace', mainTarget: 'Z2 Pace', coolTarget: 'Z1 Pace' }),
      cues: ['Start easy and keep effort conversational for at least the first half.', 'Take fluids/energy every 30–40 min on runs over 75 min.', 'Finish with steady form and a slight negative split if comfortable.'],
      purpose: 'Extend running endurance with a controlled long Z2 run.', why: 'Long runs improve fat oxidation, muscular endurance and late-race form.',
      successCriterion: 'Consistent effort, steady cadence, strong form in the final 10 minutes.', primaryStimulus: 'long', loadKind: 'tss', loadValue: 0.68,
    }),
  }),
  def({
    id: 'running_tempo', family: 'running', name: 'Tempo Run', primaryStimulus: 'tempo', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [30, 45, 60, 75], indoorSupported: true,
    purpose: 'Improve running economy and aerobic power at comfortably hard effort.',
    cues: ['Tempo effort: 2–3 word answers only, controlled breathing.', 'Run tall with quick cadence; avoid over-striding.', 'Keep the reps evenly paced — no racing the first one.'],
    why: 'Tempo running improves aerobic power and efficiency at half-marathon-to-marathon effort.',
    successCriterion: 'Even effort across reps, RPE ~7/10, no form breakdown.',
    build: (v, indoor) => ({
      title: indoor ? 'Tempo Run — Treadmill' : 'Tempo Run',
      sections: variableIntervals({ variant: v, warmTarget: 'Z1-Z2 Pace', warmMin: 10, coolTarget: 'Z1 Pace', coolMin: 6, restMin: 2, restTarget: 'Z1 Pace', workTarget: '84-88% Pace', targetWork: 10, minReps: 2, maxReps: 4, maxWork: 15 }),
      cues: ['Tempo effort: 2–3 word answers only, controlled breathing.', 'Run tall with quick cadence; avoid over-striding.', 'Keep the reps evenly paced — no racing the first one.'],
      purpose: 'Improve running economy and aerobic power at comfortably hard effort.', why: 'Tempo running improves aerobic power and efficiency at half-marathon-to-marathon effort.',
      successCriterion: 'Even effort across reps, RPE ~7/10, no form breakdown.', primaryStimulus: 'tempo', loadKind: 'tss', loadValue: 0.84,
    }),
  }),
  def({
    id: 'running_threshold', family: 'running', name: 'Threshold Intervals', primaryStimulus: 'threshold', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [35, 45, 60, 75], indoorSupported: true,
    purpose: 'Raise sustainable running pace with controlled threshold intervals.',
    cues: ['Effort is hard but repeatable: 95–100% threshold pace, not a race.', 'Relax shoulders and hands; quick cadence ~180 spm.', 'Keep jog recoveries truly easy so each rep stays high quality.'],
    why: 'Threshold intervals improve the pace you can sustain for 20–60 minutes.',
    successCriterion: 'All reps within range with even splits and controlled breathing.',
    build: (v, indoor) => ({
      title: indoor ? 'Threshold Intervals — Treadmill' : 'Threshold Intervals',
      sections: variableIntervals({ variant: v, warmTarget: 'Z2 Pace', warmMin: 12, coolTarget: 'Z1 Pace', coolMin: 6, restMin: 2, restTarget: 'Z1 Pace', workTarget: '95-100% Pace', targetWork: 6, minReps: 3, maxReps: 6, maxWork: 10 }),
      cues: ['Effort is hard but repeatable: 95–100% threshold pace, not a race.', 'Relax shoulders and hands; quick cadence ~180 spm.', 'Keep jog recoveries truly easy so each rep stays high quality.'],
      purpose: 'Raise sustainable running pace with controlled threshold intervals.', why: 'Threshold intervals improve the pace you can sustain for 20–60 minutes.',
      successCriterion: 'All reps within range with even splits and controlled breathing.', primaryStimulus: 'threshold', loadKind: 'tss', loadValue: 0.93,
    }),
  }),
  def({
    id: 'running_vo2', family: 'running', name: 'VO2max Intervals', primaryStimulus: 'vo2', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [35, 45, 60], indoorSupported: true,
    purpose: 'Lift aerobic ceiling with short, fast running intervals.',
    cues: ['Fast but relaxed: 105–112% threshold pace, quick light feet.', 'Use full jog recoveries; stop if form falls apart.', 'Finish each rep able to do one more — do not sprint the last 10 seconds.'],
    why: 'Short intervals at VO2max improve running economy and maximal aerobic power.',
    successCriterion: '4–6 reps with consistent splits and relaxed form.',
    build: (v, indoor) => ({
      title: indoor ? 'VO2max Intervals — Treadmill' : 'VO2max Intervals',
      sections: fixedIntervals({ variant: v, warmTarget: 'Z1-Z2 Pace', warmMin: v < 40 ? 10 : 13, coolTarget: 'Z1 Pace', coolMin: 7, workMin: 3, restMin: 2, workTarget: '105-112% Pace', restTarget: 'Z1 Pace', minReps: 4, maxReps: 6 }),
      cues: ['Fast but relaxed: 105–112% threshold pace, quick light feet.', 'Use full jog recoveries; stop if form falls apart.', 'Finish each rep able to do one more — do not sprint the last 10 seconds.'],
      purpose: 'Lift aerobic ceiling with short, fast running intervals.', why: 'Short intervals at VO2max improve running economy and maximal aerobic power.',
      successCriterion: '4–6 reps with consistent splits and relaxed form.', primaryStimulus: 'vo2', loadKind: 'tss', loadValue: 1.02,
    }),
  }),
  def({
    id: 'running_strides', family: 'running', name: 'Easy Run + Strides', primaryStimulus: 'strides', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45], indoorSupported: true,
    purpose: 'Add gentle neuromuscular speed after an easy aerobic run.',
    cues: ['Strides are fast but relaxed for 20 seconds — not all-out sprints.', 'Walk or jog back fully between strides.', 'Keep the easy running genuinely easy.'],
    why: 'Short strides maintain leg speed and coordination without meaningful fatigue.',
    successCriterion: '6 crisp strides with relaxed form, easy running in between.',
    build: (v) => {
      const warm = 10;
      const strides = 6;
      const strideWork = 0.3333;
      const strideRest = 1.1667;
      const cool = 5;
      const used = warm + cool + strides * (strideWork + strideRest);
      const easy = Math.max(4, Math.round(v - used));
      return {
        title: 'Easy Run + Strides',
        sections: [
          sec('Warmup', [S(warm, 'Z2 Pace')]),
          sec('Strides', [S(strideWork, '105-110% Pace'), S(strideRest, 'Z1 Pace')], strides),
          sec('Easy Running', [S(easy, 'Z2 Pace')]),
          sec('Cooldown', [S(cool, 'Z1 Pace')]),
        ],
        cues: ['Strides are fast but relaxed for 20 seconds — not all-out sprints.', 'Walk or jog back fully between strides.', 'Keep the easy running genuinely easy.'],
        purpose: 'Add gentle neuromuscular speed after an easy aerobic run.', why: 'Short strides maintain leg speed and coordination without meaningful fatigue.',
        successCriterion: '6 crisp strides with relaxed form, easy running in between.', primaryStimulus: 'strides', loadKind: 'tss', loadValue: 0.72,
      };
    },
  }),
  def({
    id: 'running_hills', family: 'running', name: 'Hill Repeats', primaryStimulus: 'hills', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [45, 60, 75], indoorSupported: true,
    purpose: 'Build running strength and power with controlled uphill efforts.',
    cues: ['Run tall up the hill, drive knees and keep cadence quick.', 'Effort hard but controlled: 1-minute reps, not a sprint.', 'Jog down slowly and fully; use the descent to reset form.'],
    why: 'Hill repeats build leg strength and running economy with lower impact speeds than flat intervals.',
    successCriterion: '5–8 reps with even effort and no form breakdown on the final climb.',
    build: (v, indoor) => ({
      title: indoor ? 'Hill Repeats — Treadmill Incline' : 'Hill Repeats',
      sections: fixedIntervals({ variant: v, warmTarget: 'Z2 Pace', warmMin: 15, coolTarget: 'Z1 Pace', coolMin: 8, workMin: 1, restMin: 2, workTarget: '100-108% Pace', restTarget: 'Z1 Pace', minReps: 5, maxReps: 8 }),
      cues: ['Run tall up the hill, drive knees and keep cadence quick.', 'Effort hard but controlled: 1-minute reps, not a sprint.', 'Jog down slowly and fully; use the descent to reset form.'],
      purpose: 'Build running strength and power with controlled uphill efforts.', why: 'Hill repeats build leg strength and running economy with lower impact speeds than flat intervals.',
      successCriterion: '5–8 reps with even effort and no form breakdown on the final climb.', primaryStimulus: 'hills', loadKind: 'tss', loadValue: 0.9,
    }),
  }),

  /* ------------------------------ SWIMMING ------------------------------ */
  def({
    id: 'swimming_technique', family: 'swimming', name: 'Technique & Drills', primaryStimulus: 'technique', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60], indoorSupported: true,
    purpose: 'Improve stroke efficiency with relaxed technique and drill work.',
    cues: ['Prioritise smooth breathing and long body line over speed.', 'Use drills from your own routine (catch-up, fingertip drag, kick switch).', 'Rest fully between drill reps.'],
    why: 'Better technique lowers drag and makes every endurance or threshold swim more effective.',
    successCriterion: 'Relaxed breathing, improved feel for the water, no breathlessness.',
    build: (v) => {
      const main = Math.max(8, v - 6 - 9 - 3);
      return {
        title: 'Technique & Drills',
        sections: [
          sec('Warmup', [S(6, 'Z1 Pace')]),
          sec('Drills', [S(1, 'Z2 Pace', 'Drill'), S(0.5, 'Z1 Pace', 'Rest')], 6),
          sec('Main Set', [S(main, 'Z2 Pace', 'Smooth swimming')]),
          sec('Cooldown', [S(3, 'Z1 Pace')]),
        ],
        cues: ['Prioritise smooth breathing and long body line over speed.', 'Use drills from your own routine (catch-up, fingertip drag, kick switch).', 'Rest fully between drill reps.'],
        purpose: 'Improve stroke efficiency with relaxed technique and drill work.', why: 'Better technique lowers drag and makes every endurance or threshold swim more effective.',
        successCriterion: 'Relaxed breathing, improved feel for the water, no breathlessness.', primaryStimulus: 'technique', loadKind: 'tss', loadValue: 0.6,
      };
    },
  }),
  def({
    id: 'swimming_endurance', family: 'swimming', name: 'Aerobic Swim', primaryStimulus: 'endurance', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60, 75], indoorSupported: true,
    purpose: 'Build swim-specific aerobic endurance with steady laps.',
    cues: ['Steady aerobic swimming: keep breathing relaxed and rhythm smooth.', 'Pause 20–30 s at the wall if form or breathing deteriorates.', 'Long axis rotation from the hips; do not muscle the catch.'],
    why: 'Steady swimming improves aerobic fitness and comfort in the water.',
    successCriterion: 'Continuous steady swimming with relaxed breathing and consistent splits.',
    build: (v) => ({
      title: 'Aerobic Swim',
      sections: steady({ variant: v, warmMin: 6, coolMin: 4, warmTarget: 'Z1 Pace', mainTarget: 'Z2 Pace', coolTarget: 'Z1 Pace' }),
      cues: ['Steady aerobic swimming: keep breathing relaxed and rhythm smooth.', 'Pause 20–30 s at the wall if form or breathing deteriorates.', 'Long axis rotation from the hips; do not muscle the catch.'],
      purpose: 'Build swim-specific aerobic endurance with steady laps.', why: 'Steady swimming improves aerobic fitness and comfort in the water.',
      successCriterion: 'Continuous steady swimming with relaxed breathing and consistent splits.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.68,
    }),
  }),
  def({
    id: 'swimming_css', family: 'swimming', name: 'CSS / Threshold Swim', primaryStimulus: 'threshold', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [35, 45, 60], indoorSupported: true,
    purpose: 'Raise sustainable swim pace with CSS-paced repeats.',
    cues: ['Hold 95–102% CSS/threshold pace with even splits.', 'Short rests (30–45 s): keep technique intact even when breathing gets harder.', 'If form breaks down, end the set rather than thrashing.'],
    why: 'Swimming just below threshold improves the pace you can sustain in a race.',
    successCriterion: '4–8 reps with consistent splits and maintained technique.',
    build: (v) => {
      const warm = 8;
      const cool = 4;
      const rest = 0.75;
      const budget = Math.max(10, v - warm - cool);
      let reps = clamp(Math.round(budget / 2.75), 4, 8);
      let work = roundHalf(clamp(budget / reps - rest, 1, 4) * 2) / 2;
      // quarter-minute precision
      work = Math.floor(clamp(budget / reps - rest, 1, 4) * 4) / 4;
      let used = reps * (work + rest);
      while (used > budget && reps > 4) { reps -= 1; work = Math.floor(clamp(budget / reps - rest, 1, 4) * 4) / 4; used = reps * (work + rest); }
      const coolTotal = cool + Math.max(0, budget - used);
      return {
        title: 'CSS / Threshold Swim',
        sections: [
          sec('Warmup', [S(warm, 'Z2 Pace')]),
          sec('CSS Set', [S(work, '95-102% Pace'), S(rest, 'Z1 Pace', 'Rest')], reps),
          sec('Cooldown', [S(coolTotal, 'Z1 Pace')]),
        ],
        cues: ['Hold 95–102% CSS/threshold pace with even splits.', 'Short rests (30–45 s): keep technique intact even when breathing gets harder.', 'If form breaks down, end the set rather than thrashing.'],
        purpose: 'Raise sustainable swim pace with CSS-paced repeats.', why: 'Swimming just below threshold improves the pace you can sustain in a race.',
        successCriterion: '4–8 reps with consistent splits and maintained technique.', primaryStimulus: 'threshold', loadKind: 'tss', loadValue: 0.9,
      };
    },
  }),
  def({
    id: 'swimming_openwater', family: 'swimming', name: 'Open-Water Simulation', primaryStimulus: 'endurance', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [45, 60, 90], indoorSupported: false,
    purpose: 'Practise sustained swimming with pace changes and sighting.',
    cues: ['Swim continuous blocks with a steady rhythm and regular sighting.', 'Include short surges to simulate race starts and drafting.', 'Practise breathing to both sides; stay relaxed in chop.'],
    why: 'Open-water simulation builds comfort with continuous swimming, sighting and pace changes.',
    successCriterion: 'Complete the main blocks with good form and relaxed breathing.',
    build: (v, indoor) => {
      const warm = 8;
      const cool = 4;
      const budget = Math.max(20, v - warm - cool);
      const reps = v >= 80 ? 4 : 3;
      const surge = 1;
      const work = Math.floor((budget / reps - surge) * 2) / 2;
      const used = reps * (work + surge);
      const coolTotal = cool + Math.max(0, budget - used);
      return {
        title: indoor ? 'Open-Water Simulation — Pool' : 'Open-Water Simulation',
        sections: [
          sec('Warmup', [S(warm, 'Z2 Pace')]),
          sec('Race Blocks', [S(work, 'Z2-Z3 Pace', 'Steady with sighting'), S(surge, '92-96% Pace', 'Surge')], reps),
          sec('Cooldown', [S(coolTotal, 'Z1 Pace')]),
        ],
        cues: ['Swim continuous blocks with a steady rhythm and regular sighting.', 'Include short surges to simulate race starts and drafting.', 'Practise breathing to both sides; stay relaxed in chop.'],
        purpose: 'Practise sustained swimming with pace changes and sighting.', why: 'Open-water simulation builds comfort with continuous swimming, sighting and pace changes.',
        successCriterion: 'Complete the main blocks with good form and relaxed breathing.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.82,
      };
    },
  }),

  /* ------------------------------- ROWING ------------------------------- */
  def({
    id: 'rowing_steady', family: 'rowing', name: 'Steady Row', primaryStimulus: 'endurance', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60, 75], indoorSupported: true,
    purpose: 'Build aerobic rowing fitness with steady Zone 2 work.',
    cues: ['Legs–body–arms sequence; keep the slide smooth.', 'Stroke rate 20–24 spm, steady breathing.', 'Keep the first 10 minutes especially controlled.'],
    why: 'Steady rowing builds aerobic capacity with low impact.',
    successCriterion: 'Consistent split/effort and relaxed technique throughout.',
    build: (v, indoor) => ({
      title: indoor ? 'Steady Row — Indoor' : 'Steady Row',
      sections: steady({ variant: v, warmMin: 6, coolMin: 4, warmTarget: 'ramp 50-68%', mainTarget: '65-72% 22spm', coolTarget: '55% 20spm' }),
      cues: ['Legs–body–arms sequence; keep the slide smooth.', 'Stroke rate 20–24 spm, steady breathing.', 'Keep the first 10 minutes especially controlled.'],
      purpose: 'Build aerobic rowing fitness with steady Zone 2 work.', why: 'Steady rowing builds aerobic capacity with low impact.',
      successCriterion: 'Consistent split/effort and relaxed technique throughout.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.68,
    }),
  }),
  def({
    id: 'rowing_threshold', family: 'rowing', name: 'Threshold Row', primaryStimulus: 'threshold', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [35, 45, 60], indoorSupported: true,
    purpose: 'Improve sustainable rowing power with threshold blocks.',
    cues: ['Hold 92–98% threshold effort with even splits.', 'Stroke rate 24–28 spm; connect the legs before pulling.', 'Easy paddle between reps; do not race the rest.'],
    why: 'Threshold intervals raise the power you can sustain for longer rows and cross-training.',
    successCriterion: '3–5 reps with consistent splits and good technique.',
    build: (v, indoor) => ({
      title: indoor ? 'Threshold Row — Indoor' : 'Threshold Row',
      sections: variableIntervals({ variant: v, warmTarget: 'ramp 50-70%', warmMin: 10, coolTarget: 'ramp 60-50%', coolMin: 5, restMin: 2, restTarget: '55% 20spm', workTarget: '92-98% 26spm', targetWork: 5, minReps: 3, maxReps: 5, maxWork: 8 }),
      cues: ['Hold 92–98% threshold effort with even splits.', 'Stroke rate 24–28 spm; connect the legs before pulling.', 'Easy paddle between reps; do not race the rest.'],
      purpose: 'Improve sustainable rowing power with threshold blocks.', why: 'Threshold intervals raise the power you can sustain for longer rows and cross-training.',
      successCriterion: '3–5 reps with consistent splits and good technique.', primaryStimulus: 'threshold', loadKind: 'tss', loadValue: 0.92,
    }),
  }),
  def({
    id: 'rowing_intervals', family: 'rowing', name: 'Rowing Intervals', primaryStimulus: 'vo2', keyEligible: true,
    phases: ['build', 'peak'], variantsMinutes: [30, 45, 60], indoorSupported: true,
    purpose: 'Sharpen high-intensity rowing with short hard intervals.',
    cues: ['Hard but controlled: 105–112% threshold effort.', 'Longer rest than work — keep each rep powerful and clean.', 'Stop the set if splits slow by more than 3–4 s in two consecutive reps.'],
    why: 'Short intervals improve maximal aerobic power and stroke power.',
    successCriterion: '5–10 reps with consistent splits and no technique breakdown.',
    build: (v, indoor) => ({
      title: indoor ? 'Rowing Intervals — Indoor' : 'Rowing Intervals',
      sections: fixedIntervals({ variant: v, warmTarget: 'ramp 50-70%', warmMin: 10, coolTarget: 'ramp 60-50%', coolMin: 5, workMin: 1, restMin: 1, workTarget: '105-112% 28spm', restTarget: '50% 20spm', minReps: 5, maxReps: 10 }),
      cues: ['Hard but controlled: 105–112% threshold effort.', 'Longer rest than work — keep each rep powerful and clean.', 'Stop the set if splits slow by more than 3–4 s in two consecutive reps.'],
      purpose: 'Sharpen high-intensity rowing with short hard intervals.', why: 'Short intervals improve maximal aerobic power and stroke power.',
      successCriterion: '5–10 reps with consistent splits and no technique breakdown.', primaryStimulus: 'vo2', loadKind: 'tss', loadValue: 1.0,
    }),
  }),

  /* ------------------------------ STRENGTH ------------------------------ */
  def({
    id: 'strength_cycling_a', family: 'strength', name: 'Cycling Strength A — Squat & Hinge', primaryStimulus: 'strength', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60], indoorSupported: true,
    purpose: 'Build lower-body strength and durability for cycling.',
    cues: ['Leave 2–3 reps in reserve on every set (RPE 7–8).', 'Control the eccentric; full range of motion.', 'Keep at least 24 h between this session and key cycling intensity.'],
    why: 'Strong legs and a resilient trunk improve force production and reduce injury risk on long rides.',
    successCriterion: 'Complete all sets with stable technique and no pain.',
    build: (v) => {
      const sets = v >= 45 ? 3 : 2;
      return {
        title: 'Cycling Strength A — Squat & Hinge',
        sections: [sec('Session', [T('Purpose: lower-body strength and durability for cycling. RPE 7–8, 2–3 reps in reserve.')])],
        cues: ['Leave 2–3 reps in reserve on every set (RPE 7–8).', 'Control the eccentric; full range of motion.', 'Keep at least 24 h between this session and key cycling intensity.'],
        purpose: 'Build lower-body strength and durability for cycling.', why: 'Strong legs and a resilient trunk improve force production and reduce injury risk on long rides.',
        successCriterion: 'Complete all sets with stable technique and no pain.', primaryStimulus: 'strength', loadKind: 'perHour', loadValue: 28,
        // stash sets in sections via a custom text step block below
        ...({
          customLines: [
            `1. Back squat — ${sets} x 6 @ RPE 7–8 (rest 2–3 min)`,
            `2. Single-leg Romanian deadlift — ${sets} x 8/side @ RPE 7 (rest 90 s)`,
            `3. Calf raises — ${sets} x 12 @ RPE 8 (rest 60 s)`,
            `4. Dead bug — ${sets} x 8/side (slow, ribs down)`,
            'Finish with 5 min easy mobility (hips + ankles).',
          ],
        } as object),
      };
    },
  }),
  def({
    id: 'strength_cycling_b', family: 'strength', name: 'Cycling Strength B — Posterior Chain & Core', primaryStimulus: 'strength', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60], indoorSupported: true,
    purpose: 'Develop posterior-chain strength and core stability for cycling.',
    cues: ['Brace the trunk before every rep.', 'Hips drive the movement — do not arch the lower back.', 'Keep at least 24 h between this session and key cycling intensity.'],
    why: 'Hip extensors and trunk endurance support sustainable power and comfortable positions.',
    successCriterion: 'All sets completed with control and no lower-back discomfort.',
    build: (v) => {
      const sets = v >= 45 ? 3 : 2;
      return {
        title: 'Cycling Strength B — Posterior Chain & Core',
        sections: [sec('Session', [T('Purpose: posterior chain and core strength for cycling.')])],
        cues: ['Brace the trunk before every rep.', 'Hips drive the movement — do not arch the lower back.', 'Keep at least 24 h between this session and key cycling intensity.'],
        purpose: 'Develop posterior-chain strength and core stability for cycling.', why: 'Hip extensors and trunk endurance support sustainable power and comfortable positions.',
        successCriterion: 'All sets completed with control and no lower-back discomfort.', primaryStimulus: 'strength', loadKind: 'perHour', loadValue: 26,
        ...({
          customLines: [
            `1. Barbell or single-leg hip thrust — ${sets} x 8 @ RPE 7–8 (rest 2 min)`,
            `2. Split squat — ${sets} x 8/side @ RPE 7 (rest 90 s)`,
            `3. Hamstring curl or Nordic negative — ${sets} x 6 @ RPE 7 (rest 90 s)`,
            `4. Side plank — ${sets} x 30 s/side`,
            'Finish with 5 min hip-flexor and thoracic mobility.',
          ],
        } as object),
      };
    },
  }),
  def({
    id: 'strength_core_durability', family: 'strength', name: 'Core & Durability', primaryStimulus: 'strength', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [20, 30, 45], indoorSupported: true,
    purpose: 'Maintain trunk endurance and hip stability with a short home-friendly session.',
    cues: ['Quality over speed — slow, controlled breaths.', 'Stop any exercise that causes sharp pain.', 'This session should leave you feeling better, not wrecked.'],
    why: 'Short durability sessions fit around hard training without stealing recovery.',
    successCriterion: 'Full circuit completed with steady breathing and good alignment.',
    build: (v) => {
      const sets = v >= 30 ? 3 : 2;
      return {
        title: 'Core & Durability',
        sections: [sec('Session', [T('Purpose: 15–25 minutes of trunk and hip durability.')])],
        cues: ['Quality over speed — slow, controlled breaths.', 'Stop any exercise that causes sharp pain.', 'This session should leave you feeling better, not wrecked.'],
        purpose: 'Maintain trunk endurance and hip stability with a short home-friendly session.', why: 'Short durability sessions fit around hard training without stealing recovery.',
        successCriterion: 'Full circuit completed with steady breathing and good alignment.', primaryStimulus: 'strength', loadKind: 'perHour', loadValue: 18,
        ...({
          customLines: [
            `1. Copenhagen plank — ${sets} x 20 s/side`,
            `2. Pallof press or band anti-rotation — ${sets} x 10/side`,
            `3. Single-leg balance / reach — ${sets} x 30 s/side`,
            `4. Push-up — ${sets} x 6–10 @ RPE 7`,
            '5. 5 min mobility: ankles, hips, thoracic spine.',
          ],
        } as object),
      };
    },
  }),

  /* ------------------------------- GENERIC ------------------------------- */
  def({
    id: 'generic_easy', family: 'generic', name: 'Easy Cross-Training', primaryStimulus: 'recovery', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [20, 30, 45, 60], indoorSupported: true,
    purpose: 'Add low-intensity aerobic movement that supports recovery.',
    cues: ['Keep effort easy: Zone 1–2 by HR or RPE 3–4.', 'Choose low-impact cross-training (walk, hike, ski erg, elliptical).', 'Stop if fatigue or soreness increases.'],
    why: 'Low-intensity cross-training adds aerobic stimulus without heavy impact or soreness.',
    successCriterion: 'Conversational effort for the full duration, finishing fresher.',
    build: (v, indoor) => ({
      title: indoor ? 'Easy Cross-Training — Indoor' : 'Easy Cross-Training',
      sections: steady({ variant: v, warmMin: 5, coolMin: 5, warmTarget: 'Z1 HR', mainTarget: 'Z1-Z2 HR', coolTarget: 'Z1 HR' }),
      cues: ['Keep effort easy: Zone 1–2 by HR or RPE 3–4.', 'Choose low-impact cross-training (walk, hike, ski erg, elliptical).', 'Stop if fatigue or soreness increases.'],
      purpose: 'Add low-intensity aerobic movement that supports recovery.', why: 'Low-intensity cross-training adds aerobic stimulus without heavy impact or soreness.',
      successCriterion: 'Conversational effort for the full duration, finishing fresher.', primaryStimulus: 'recovery', loadKind: 'tss', loadValue: 0.55,
    }),
  }),
  def({
    id: 'generic_moderate', family: 'generic', name: 'Steady Cross-Training', primaryStimulus: 'endurance', keyEligible: false,
    phases: ALL_PHASES, variantsMinutes: [30, 45, 60, 75, 90], indoorSupported: true,
    purpose: 'Maintain aerobic fitness with steady cross-training.',
    cues: ['Hold Zone 2 by HR or RPE 5–6.', 'Pick a modality that does not load sore legs (hike, ski erg, elliptical, rowing).', 'Keep breathing rhythmic and controlled.'],
    why: 'Steady aerobic work maintains fitness when changing modality or working around weather.',
    successCriterion: 'Steady Zone 2 effort with even breathing throughout.',
    build: (v, indoor) => ({
      title: indoor ? 'Steady Cross-Training — Indoor' : 'Steady Cross-Training',
      sections: steady({ variant: v, warmMin: 6, coolMin: 4, warmTarget: 'Z1 HR', mainTarget: 'Z2 HR', coolTarget: 'Z1 HR' }),
      cues: ['Hold Zone 2 by HR or RPE 5–6.', 'Pick a modality that does not load sore legs (hike, ski erg, elliptical, rowing).', 'Keep breathing rhythmic and controlled.'],
      purpose: 'Maintain aerobic fitness with steady cross-training.', why: 'Steady aerobic work maintains fitness when changing modality or working around weather.',
      successCriterion: 'Steady Zone 2 effort with even breathing throughout.', primaryStimulus: 'endurance', loadKind: 'tss', loadValue: 0.68,
    }),
  }),
  def({
    id: 'generic_long', family: 'generic', name: 'Long Cross-Training Day', primaryStimulus: 'long', keyEligible: true,
    phases: ['base', 'build'], variantsMinutes: [60, 90, 120, 150, 180], indoorSupported: true,
    purpose: 'Accumulate long aerobic volume in a low-impact modality.',
    cues: ['Keep effort in Zone 2 HR or RPE 5–6 for the whole session.', 'Fuel and hydrate as you would on a long ride.', 'Choose a modality that does not aggravate any niggle.'],
    why: 'Long low-impact sessions build aerobic endurance while sparing the legs from repeated impact.',
    successCriterion: 'Balanced effort throughout with no late fade.',
    build: (v, indoor) => ({
      title: indoor ? 'Long Cross-Training Day — Indoor' : 'Long Cross-Training Day',
      sections: steady({ variant: v, warmMin: 8, coolMin: 5, warmTarget: 'Z1 HR', mainTarget: 'Z2 HR', coolTarget: 'Z1 HR' }),
      cues: ['Keep effort in Zone 2 HR or RPE 5–6 for the whole session.', 'Fuel and hydrate as you would on a long ride.', 'Choose a modality that does not aggravate any niggle.'],
      purpose: 'Accumulate long aerobic volume in a low-impact modality.', why: 'Long low-impact sessions build aerobic endurance while sparing the legs from repeated impact.',
      successCriterion: 'Balanced effort throughout with no late fade.', primaryStimulus: 'long', loadKind: 'tss', loadValue: 0.68,
    }),
  }),
];

const BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));

/* -------------------------------------------------------------------------- */
/*  Public catalog API                                                         */
/* -------------------------------------------------------------------------- */

export function listTemplates(family?: SportFamily): WorkoutTemplate[] {
  return TEMPLATES.filter((t) => !family || t.family === family).map(({ build: _build, ...meta }) => meta);
}

export function getTemplate(id: string): WorkoutTemplate | undefined {
  const t = BY_ID.get(id);
  if (!t) return undefined;
  const { build: _build, ...meta } = t;
  return meta;
}

export function getTemplateDef(id: string): TemplateDef | undefined {
  return BY_ID.get(id);
}

export function nearestVariant(template: WorkoutTemplate, requested?: number): number {
  const variants = [...template.variantsMinutes].sort((a, b) => a - b);
  if (!variants.length) return requested ?? 60;
  if (requested === undefined || requested === null || Number.isNaN(Number(requested))) {
    const pref = template.family === 'strength' ? 45 : template.family === 'cycling' && template.primaryStimulus === 'long' ? 120 : 60;
    return variants.reduce((best, cur) => (Math.abs(cur - pref) < Math.abs(best - pref) ? cur : best), variants[0]);
  }
  const req = clamp(Math.round(Number(requested)), 15, 300);
  // Explicit requests below the template's shortest catalog variant are honoured for "Fit my time"
  // (the builder scales safely); above the longest variant we cap at the longest variant.
  if (req < variants[0]) return req;
  if (req > variants[variants.length - 1]) return variants[variants.length - 1];
  return variants.reduce((best, cur) => (Math.abs(cur - req) < Math.abs(best - req) ? cur : best), variants[0]);
}

function customLinesOf(built: Built): string[] {
  const maybe = built as unknown as { customLines?: string[] };
  return maybe.customLines ?? [];
}

export function renderWorkout(options: RenderWorkoutOptions): RenderedWorkout {
  const t = BY_ID.get(options.templateId);
  if (!t) throw new Error(`Unknown workout template: ${options.templateId}`);
  const variant = nearestVariant(t, options.durationMinutes);
  const indoor = Boolean(options.indoor) && t.indoorSupported;
  const built = t.build(variant, indoor);
  const warmupExtra = Math.max(0, Math.min(20, Number(options.warmupExtraMin ?? 0)));
  const factor = options.weatherFactor && options.weatherFactor < 1 ? Math.max(0.85, Math.min(1, options.weatherFactor)) : undefined;

  // Strength: readable session text, no fake interval syntax.
  if (t.family === 'strength') {
    const lines = customLinesOf(built);
    const description = [`${built.title} — ${variant} min`, '', ...lines].join('\n');
    const cues = [...built.cues];
    return {
      templateId: t.id, title: options.titleOverride ?? built.title, family: t.family, primaryStimulus: built.primaryStimulus,
      durationMin: variant, indoor, description,
      steps: [{ kind: 'section', label: built.title }, ...lines.map((line) => ({ kind: 'text' as const, text: line }))],
      expectedLoad: Math.round((variant / 60) * built.loadValue), cues, purpose: built.purpose, why: built.why, successCriterion: built.successCriterion,
    };
  }

  const sections: SectionSpec[] = built.sections.map((s) => ({ ...s, steps: s.steps.map((st) => ({ ...st })) }));
  // warmupExtraMin: add easy warm-up minutes to the first section.
  if (warmupExtra > 0 && sections.length) {
    const first = sections[0];
    const hasSteps = first.steps.some((st) => st.durationMin);
    if (hasSteps) first.steps.unshift(S(warmupExtra, t.family === 'cycling' ? '55% 85rpm' : t.family === 'running' ? 'Z1-Z2 Pace' : 'Z1 HR', 'Extra warm-up'));
  }

  let total = 0;
  const descriptionLines: string[] = [];
  const steps: RenderStep[] = [];
  sections.forEach((s, idx) => {
    if (idx > 0) descriptionLines.push('');
    const header = s.repeats && s.repeats > 1 ? `${s.name} ${s.repeats}x` : s.name;
    descriptionLines.push(header);
    steps.push({ kind: 'section', label: header, repeats: s.repeats });
    for (const st of s.steps) {
      if (!st.durationMin || !st.target) continue;
      const target = applyWeatherFactor(st.target, factor);
      const line = `- ${st.label ? `${st.label} ` : ''}${fmtDur(st.durationMin)} ${target}`;
      descriptionLines.push(line);
      steps.push({ kind: 'step', label: st.label, durationMin: st.durationMin, target });
      total += st.durationMin * (s.repeats ?? 1);
    }
  });
  if (total <= 0) total = variant;
  // Ensure duration reflects actual rendered work (variant + extra warm-up).
  const durationMin = Math.round(Math.max(variant, total));
  const expectedLoad = Math.round((total / 60) * built.loadValue * built.loadValue * 100);

  const cues = [...built.cues];
  if (indoor && t.family === 'cycling') cues.push('Indoor session: trainer/Zwift-friendly — steady ERG blocks, no steering or braking needed.');
  if (factor) cues.push(`Targets capped to ${Math.round(factor * 100)}% for conditions; prioritise effort and form over hitting the original numbers.`);
  if (warmupExtra > 0) cues.push(`Extended warm-up by ${warmupExtra} min — start very easy and only then begin the main set.`);

  return {
    templateId: t.id,
    title: options.titleOverride ?? built.title,
    family: t.family,
    primaryStimulus: built.primaryStimulus,
    durationMin,
    indoor,
    description: descriptionLines.join('\n'),
    steps,
    expectedLoad,
    cues,
    purpose: built.purpose,
    why: built.why,
    successCriterion: built.successCriterion,
  };
}

/** Exposed for tests & generators that need explicit template metadata. */
export const ALL_TEMPLATE_IDS = TEMPLATES.map((t) => t.id);
