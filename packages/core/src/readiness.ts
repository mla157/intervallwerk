import type { Checkin, ReadinessDriver, ReadinessResult, WellnessDay } from './types';

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function valid(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function scoreToStatus(score: number | null): 'green' | 'amber' | 'red' | 'checkin' {
  if (score === null) return 'checkin';
  if (score >= 70) return 'green';
  if (score >= 45) return 'amber';
  return 'red';
}

function baselineZ(history: WellnessDay[], date: string, field: keyof WellnessDay, todayValue: number, higherIsBetter: boolean): { z: number; median: number; n: number } | null {
  const cutoff = new Date(`${date}T00:00:00Z`).getTime();
  const values: number[] = [];
  for (const day of history) {
    if (day.date >= date) continue;
    if (cutoff - new Date(`${day.date}T00:00:00Z`).getTime() > 28 * 86_400_000) continue;
    const v = day[field];
    if (valid(v)) values.push(v);
  }
  if (values.length < 7) return null;
  const med = median(values);
  const deviations = values.map((v) => Math.abs(v - med));
  const mad = median(deviations);
  const fallback = Math.max(0.5, Math.abs(med) * 0.03);
  const scale = Math.max(1.4826 * mad, fallback);
  const z = (todayValue - med) / scale;
  return { z: clamp(higherIsBetter ? z : -z, -2.5, 2.5), median: med, n: values.length };
}

function todayRow(history: WellnessDay[], date: string): WellnessDay {
  const found = history.find((d) => d.date === date);
  return found ?? { date };
}

function checkinRecoverySignal(c: Checkin): number | null {
  const parts: number[] = [];
  if (valid(c.sleepQuality)) parts.push((c.sleepQuality - 3) / 2);
  if (valid(c.energy)) parts.push((c.energy - 3) / 2);
  if (!parts.length) return null;
  return clamp(parts.reduce((a, b) => a + b, 0) / parts.length, -1, 1) * 1.8;
}

function checkinLoadSignal(c: Checkin): number | null {
  const parts: number[] = [];
  if (valid(c.soreness)) parts.push(-(c.soreness - 3) / 2);
  if (valid(c.stress)) parts.push(-(c.stress - 3) / 2);
  if (!parts.length) return null;
  return clamp(parts.reduce((a, b) => a + b, 0) / parts.length, -1, 1) * 1.8;
}

/** ICU subjective fields: soreness/fatigue/stress higher = worse; sleepQuality/mood/motivation/injury lower = better. */
function icuSubjectiveSignal(today: WellnessDay): number | null {
  const parts: number[] = [];
  if (valid(today.soreness)) parts.push(clamp(-(today.soreness - 2) / 2, -1, 1));
  if (valid(today.fatigue)) parts.push(clamp(-(today.fatigue - 2) / 2, -1, 1));
  if (valid(today.stress)) parts.push(clamp(-(today.stress - 2) / 2, -1, 1));
  if (valid(today.mood)) parts.push(clamp(-((today.mood - 2.5) / 1.5), -1, 1));
  if (valid(today.motivation)) parts.push(clamp(-((today.motivation - 2.5) / 1.5), -1, 1));
  if (valid(today.injury)) parts.push(clamp(-((today.injury - 2.5) / 1.5), -1, 1));
  if (valid(today.sleepQuality)) parts.push(clamp(-((today.sleepQuality - 2.5) / 1.5), -1, 1));
  if (!parts.length) return null;
  return (parts.reduce((a, b) => a + b, 0) / parts.length) * 1.6;
}

export function computeReadiness(input: {
  date: string;
  history: WellnessDay[];
  checkin?: Checkin;
  override?: 'green' | 'amber' | 'red';
  overrideReason?: string;
}): ReadinessResult {
  const { date, history, checkin, override } = input;
  const today = todayRow(history, date);
  const components: Record<string, number | null> = {};
  const drivers: ReadinessDriver[] = [];
  const flags: string[] = [];

  interface Signal {
    key: string;
    weight: number;
    value: number | null;
    label: string;
    detail: string;
  }
  const signals: Signal[] = [];

  // HRV — prefer rMSSD (hrv) when enough baseline readings exist; never mix with SDNN.
  let hrvSignal: number | null = null;
  let hrvDetail = 'no baseline';
  const hrvToday = valid(today.hrv) ? today.hrv : valid(today.hrvSDNN) ? today.hrvSDNN : null;
  if (hrvToday !== null) {
    const useHrv = valid(today.hrv) ? baselineZ(history, date, 'hrv', today.hrv, true) : null;
    const useSdnn = useHrv ? null : valid(today.hrvSDNN) ? baselineZ(history, date, 'hrvSDNN', today.hrvSDNN, true) : null;
    const b = useHrv ?? useSdnn;
    if (b) {
      hrvSignal = b.z;
      hrvDetail = `${Math.round(hrvToday)} vs ${Math.round(b.median)} baseline (${b.z >= 0 ? '+' : ''}${round1(b.z)}σ)`;
    }
  }
  components.hrv = hrvSignal;
  signals.push({ key: 'hrv', weight: 25, value: hrvSignal, label: 'HRV', detail: hrvDetail });

  // Resting HR — higher than own baseline is negative.
  let rhrSignal: number | null = null;
  let rhrDetail = 'no baseline';
  if (valid(today.restingHR)) {
    const b = baselineZ(history, date, 'restingHR', today.restingHR, false);
    if (b) {
      rhrSignal = b.z;
      rhrDetail = `${Math.round(today.restingHR)} bpm vs ${Math.round(b.median)} baseline (${b.z >= 0 ? '+' : ''}${round1(b.z)}σ)`;
    }
  }
  components.restingHR = rhrSignal;
  signals.push({ key: 'restingHR', weight: 15, value: rhrSignal, label: 'Resting HR', detail: rhrDetail });

  // Sleep — duration and sleep score (whichever is available), z-scored against own baseline.
  const sleepZ: number[] = [];
  const sleepDetails: string[] = [];
  if (valid(today.sleepSecs)) {
    const hours = today.sleepSecs / 3600;
    const b = baselineZ(history, date, 'sleepSecs', today.sleepSecs, true);
    if (b) {
      sleepZ.push(clamp(b.z, -2, 1.5));
      sleepDetails.push(`${hours.toFixed(1)} h vs ${(b.median / 3600).toFixed(1)} h`);
    }
  }
  if (valid(today.sleepScore)) {
    const b = baselineZ(history, date, 'sleepScore', today.sleepScore, true);
    if (b) {
      sleepZ.push(clamp(b.z, -2, 1.5));
      sleepDetails.push(`score ${Math.round(today.sleepScore)} vs ${Math.round(b.median)}`);
    }
  }
  const sleepSignal = sleepZ.length ? sleepZ.reduce((a, b) => a + b, 0) / sleepZ.length : null;
  components.sleep = sleepSignal;
  signals.push({ key: 'sleep', weight: 25, value: sleepSignal, label: 'Sleep', detail: sleepDetails.join(' · ') || 'no baseline' });

  // Subjective — explicit check-in preferred; two sub-groups when a check-in is present.
  let checkinRecovery: number | null = null;
  let checkinLoad: number | null = null;
  if (checkin) {
    checkinRecovery = checkinRecoverySignal(checkin);
    checkinLoad = checkinLoadSignal(checkin);
    if (checkinRecovery !== null) signals.push({ key: 'checkin_recovery', weight: 10, value: checkinRecovery, label: 'Check-in: sleep & energy', detail: describeCheckin(checkinRecovery, checkin) });
    if (checkinLoad !== null) signals.push({ key: 'checkin_load', weight: 10, value: checkinLoad, label: 'Check-in: body & stress', detail: describeCheckin(checkinLoad, checkin) });
    components.checkin = checkinRecovery !== null && checkinLoad !== null ? (checkinRecovery + checkinLoad) / 2 : checkinRecovery ?? checkinLoad;
  } else {
    const subj = icuSubjectiveSignal(today);
    components.subjective = subj;
    signals.push({ key: 'subjective', weight: 20, value: subj, label: 'How you feel', detail: subj === null ? 'no subjective data' : describeSubjective(subj) });
  }

  // Load context — TSB and ramp rate.
  let loadSignal: number | null = null;
  let loadDetail = 'no load data';
  if (valid(today.ctl) && valid(today.atl)) {
    const tsb = today.ctl - today.atl;
    let s = clamp(tsb / 15, -1.6, 1.6);
    const parts = [`TSB ${tsb >= 0 ? '+' : ''}${tsb.toFixed(1)}`];
    if (valid(today.rampRate)) {
      const rampScore = clamp((5 - today.rampRate) / 5, -1, 1);
      s += rampScore * 0.5;
      parts.push(`ramp ${today.rampRate.toFixed(1)}`);
    }
    loadSignal = clamp(s, -2.2, 2.2);
    loadDetail = parts.join(' · ');
  } else if (valid(today.rampRate)) {
    loadSignal = clamp((5 - today.rampRate) / 3, -2, 2);
    loadDetail = `ramp ${today.rampRate.toFixed(1)}`;
  }
  components.load = loadSignal;
  signals.push({ key: 'load', weight: 15, value: loadSignal, label: 'Load & freshness', detail: loadDetail });

  // Risk flags
  if (checkin?.illness) flags.push('illness');
  if (checkin?.pain) flags.push('pain');
  if (valid(today.injury) && today.injury >= 3) flags.push('injury');
  if (valid(today.soreness) && today.soreness >= 4) flags.push('very_sore');

  const present = signals.filter((s): s is Signal & { value: number } => s.value !== null);
  const totalWeight = present.reduce((a, s) => a + s.weight, 0);
  const groupCount = present.length;
  let score: number | null = null;
  if (groupCount >= 2 && totalWeight > 0) {
    const weighted = present.reduce((a, s) => a + s.value * s.weight, 0) / totalWeight;
    score = clamp(Math.round(50 + 18 * weighted), 0, 100);
  }

  let confidence: ReadinessResult['confidence'] =
    groupCount >= 4 ? 'high' : groupCount === 3 ? 'medium' : groupCount === 2 ? 'low' : 'none';
  let status: ReadinessResult['status'];
  if (flags.includes('illness') || flags.includes('pain') || flags.includes('injury')) {
    status = 'red';
  } else {
    status = scoreToStatus(score);
  }
  if (flags.includes('illness') || flags.includes('pain') || flags.includes('injury')) confidence = confidence === 'none' ? 'low' : confidence;

  // Drivers from component values.
  for (const s of present) {
    if (s.value === null) continue;
    if (s.value > 0.35) drivers.push({ key: s.key, label: s.label, direction: 'positive', detail: s.detail });
    else if (s.value < -0.35) drivers.push({ key: s.key, label: s.label, direction: 'negative', detail: s.detail });
  }
  drivers.sort((a, b) => Math.abs(Number(components[mapDriverToComponent(a.key)] ?? 0)) - Math.abs(Number(components[mapDriverToComponent(b.key)] ?? 0)));
  // Keep top 3 most informative drivers, positives first on ties.
  const compactDrivers = drivers.slice(0, 4);
  if (!compactDrivers.length && flags.length === 0) {
    compactDrivers.push({
      key: 'baseline',
      label: groupCount < 2 ? 'More data needed' : 'Within baseline',
      direction: 'neutral',
      detail: groupCount < 2 ? 'Log a check-in or sync a few nights of sleep/HRV data.' : 'Today’s signals are close to your normal range.',
    });
  }

  let actionCeiling: ReadinessResult['actionCeiling'] = status === 'green' ? 'proceed' : status === 'red' ? 'rest' : 'cap';
  if (status === 'checkin' && !flags.length) actionCeiling = 'cap';

  let summary = buildSummary(status, score, compactDrivers, flags);
  if (override) {
    flags.push(`override_${override}`);
    const base = override === 'green' ? 'proceed' : override === 'amber' ? 'cap' : 'rest';
    actionCeiling = base;
    status = override;
    summary = `Manual override to ${override}${input.overrideReason ? ` (${input.overrideReason})` : ''}. ${summary}`;
  }

  return { date, score, status, confidence, drivers: compactDrivers, components, flags, actionCeiling, summary };
}

function mapDriverToComponent(key: string): string {
  if (key === 'checkin_recovery' || key === 'checkin_load') return 'checkin';
  return key;
}

function describeCheckin(signal: number, c: Checkin): string {
  const bits: string[] = [];
  if (valid(c.sleepQuality)) bits.push(`sleep ${c.sleepQuality}/5`);
  if (valid(c.energy)) bits.push(`energy ${c.energy}/5`);
  if (valid(c.soreness)) bits.push(`soreness ${c.soreness}/5`);
  if (valid(c.stress)) bits.push(`stress ${c.stress}/5`);
  return `${bits.join(', ')}${signal < -0.4 ? ' — below par' : signal > 0.4 ? ' — strong' : ''}`;
}

function describeSubjective(signal: number): string {
  if (signal <= -0.8) return 'markers clearly below normal';
  if (signal < -0.25) return 'slightly below normal';
  if (signal > 0.4) return 'markers positive';
  return 'markers near normal';
}

function buildSummary(status: ReadinessResult['status'], score: number | null, drivers: ReadinessDriver[], flags: string[]): string {
  const neg = drivers.filter((d) => d.direction === 'negative');
  const pos = drivers.filter((d) => d.direction === 'positive');
  if (flags.includes('illness')) return 'Illness flagged — rest and recover. Do not train through fever or systemic symptoms; seek medical advice if unsure.';
  if (flags.includes('pain') || flags.includes('injury')) return 'Pain or injury flagged — remove intensity and let symptoms settle before returning to hard work.';
  if (status === 'checkin') return 'Not enough recovery data yet. Log a quick check-in so readiness can be assessed without guessing.';
  const lead = `${score}/100 readiness (${status}).`;
  if (status === 'green') {
    return `${lead} ${pos.length ? `Backed by ${pos.slice(0, 2).map((d) => d.label.toLowerCase()).join(' and ')}.` : 'Signals are within your normal range.'} You can proceed as planned.`;
  }
  if (status === 'amber') {
    return `${lead} ${neg.length ? `Main drag: ${neg.slice(0, 2).map((d) => d.label.toLowerCase()).join(' and ')}.` : 'Some signals are below your baseline.'} Keep the session but cap intensity and never add load.`;
  }
  return `${lead} ${neg.length ? `${neg.slice(0, 2).map((d) => d.detail).join('; ')}.` : 'Recovery is clearly below baseline.'} Rest or keep it to 20–40 min easy Z1.`;
}
