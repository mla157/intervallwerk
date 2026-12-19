import { describe, expect, it } from 'vitest';
import {
  ALL_TEMPLATE_IDS,
  applyWeatherToDraft,
  checkVarietyGuard,
  computeReadiness,
  evaluateWeather,
  feedbackEffect,
  generatePlan,
  getTemplate,
  listTemplates,
  renderWorkout,
  scoreToStatus,
  sportFamilyFor,
  type FixedSession,
  type PlannedSessionDraft,
  type WeatherEvaluation,
  type WeatherSessionContext,
  type WeatherSlot,
  type WellnessDay,
} from '../src/index';

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function makeHistory(days: number, today: string, overrides: { hrv?: number; rhr?: number; sleepH?: number; sleepScore?: number; ctl?: number; atl?: number; ramp?: number } = {}, base: Partial<WellnessDay> = {}): WellnessDay[] {
  const out: WellnessDay[] = [];
  const [y, m, d] = today.split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    const isToday = i === 0;
    out.push({
      date,
      hrv: isToday && overrides.hrv !== undefined ? overrides.hrv : 64 + ((i % 5) - 2) * 0.6,
      hrvSDNN: 52,
      restingHR: isToday && overrides.rhr !== undefined ? overrides.rhr : 51 + ((i % 3) - 1),
      sleepSecs: isToday && overrides.sleepH !== undefined ? Math.round(overrides.sleepH * 3600) : 7.6 * 3600 + ((i % 4) - 1.5) * 600,
      sleepScore: isToday && overrides.sleepScore !== undefined ? overrides.sleepScore : 82 + ((i % 3) - 1) * 2,
      soreness: 1, fatigue: 1, stress: 1, mood: 2, motivation: 2, injury: 1,
      ctl: overrides.ctl ?? 55, atl: overrides.atl ?? 55, rampRate: overrides.ramp ?? 4,
      ...(isToday ? base : {}),
    });
  }
  return out;
}

const activeCtx: WeatherSessionContext = { date: '2026-12-22', startTime: '18:00', sport: 'Ride', indoor: false, indoorAccess: true, durationMin: 60, primaryStimulus: 'threshold' };

function slot(date: string, time: string, feelsLikeC: number, extra: Partial<WeatherSlot> = {}): WeatherSlot {
  return { date, time, tempC: feelsLikeC - 2, feelsLikeC, windKmh: 8, gustKmh: 15, rainMm: 0, precipProbabilityPct: 5, condition: 'clear', precision: 'hourly', ...extra };
}

/* -------------------------------------------------------------------------- */
/*  Sports + catalog                                                           */
/* -------------------------------------------------------------------------- */

describe('sports', () => {
  it('maps Intervals.icu activity types into sport families', () => {
    expect(sportFamilyFor('Ride')).toBe('cycling');
    expect(sportFamilyFor('VirtualRide')).toBe('cycling');
    expect(sportFamilyFor('GravelRide')).toBe('cycling');
    expect(sportFamilyFor('Run')).toBe('running');
    expect(sportFamilyFor('TrailRun')).toBe('running');
    expect(sportFamilyFor('Swim')).toBe('swimming');
    expect(sportFamilyFor('OpenWaterSwim')).toBe('swimming');
    expect(sportFamilyFor('Rowing')).toBe('rowing');
    expect(sportFamilyFor('WeightTraining')).toBe('strength');
    expect(sportFamilyFor('Hike')).toBe('generic');
    expect(sportFamilyFor('Yoga')).toBe('other');
    expect(sportFamilyFor('')).toBe('other');
  });
});

describe('workout catalog and renderer', () => {
  it('covers all six structured families with cycling deepest', () => {
    expect(listTemplates('cycling').length).toBeGreaterThanOrEqual(9);
    expect(listTemplates('running').length).toBeGreaterThanOrEqual(6);
    expect(listTemplates('swimming').length).toBeGreaterThanOrEqual(4);
    expect(listTemplates('rowing').length).toBeGreaterThanOrEqual(3);
    expect(listTemplates('strength').length).toBeGreaterThanOrEqual(3);
    expect(listTemplates('generic').length).toBeGreaterThanOrEqual(3);
    expect(ALL_TEMPLATE_IDS.length).toBeGreaterThanOrEqual(25);
  });

  it('renders valid native workout text for every endurance template and variant', () => {
    for (const id of ALL_TEMPLATE_IDS) {
      const t = getTemplate(id)!;
      for (const v of t.variantsMinutes) {
        const r = renderWorkout({ templateId: id, durationMinutes: v, indoor: false });
        expect(r.durationMin).toBeGreaterThanOrEqual(Math.min(v, 20));
        expect(r.description.length).toBeGreaterThan(30);
        expect(r.expectedLoad).toBeGreaterThanOrEqual(0);
        if (t.family === 'strength') {
          expect(r.description).not.toMatch(/^- \d/m);
          expect(r.description).toMatch(/RPE|plank|mobility/i);
        } else {
          expect(r.description).toMatch(/Warmup/);
          expect(r.description).toMatch(/Cooldown/);
          expect(r.description.split('\n').some((l) => /^- .*\d/.test(l))).toBe(true);
          expect(r.description).not.toMatch(/NaN|undefined|-\d+(?:\.\d+)?m\b|^0s/m);
        }
      }
    }
  });

  it('renders cycling threshold with structured repeats, warm-up and cool-down', () => {
    const r = renderWorkout({ templateId: 'cycling_threshold', durationMinutes: 60 });
    expect(r.family).toBe('cycling');
    expect(r.primaryStimulus).toBe('threshold');
    expect(r.description).toContain('Warmup');
    expect(r.description).toContain('Main Set 4x');
    expect(r.description).toMatch(/- \d+m 95-102% 85-95rpm/);
    expect(r.durationMin).toBe(60);
    expect(r.expectedLoad).toBeGreaterThan(60);
  });

  it('supports time variants and indoor/outdoor rendering', () => {
    const short = renderWorkout({ templateId: 'cycling_endurance', durationMinutes: 30, indoor: false });
    const long = renderWorkout({ templateId: 'cycling_endurance', durationMinutes: 120, indoor: false });
    expect(short.durationMin).toBe(30);
    expect(long.durationMin).toBe(120);
    expect(long.expectedLoad).toBeGreaterThan(short.expectedLoad);
    const indoor = renderWorkout({ templateId: 'cycling_vo2', durationMinutes: 60, indoor: true });
    expect(indoor.indoor).toBe(true);
    expect(indoor.title).toContain('Indoor');
    expect(indoor.cues.join(' ')).toMatch(/Indoor|trainer|ERG/i);
  });

  it('caps percentage targets for weather but never HR targets', () => {
    const capped = renderWorkout({ templateId: 'cycling_sweet_spot', durationMinutes: 60, weatherFactor: 0.95 });
    const original = renderWorkout({ templateId: 'cycling_sweet_spot', durationMinutes: 60 });
    expect(capped.description).not.toBe(original.description);
    expect(capped.description).toContain('84-88%');
    expect(capped.cues.join(' ')).toMatch(/capped/i);
    const hr = renderWorkout({ templateId: 'generic_moderate', durationMinutes: 60, weatherFactor: 0.95 });
    expect(hr.description).toContain('Z2 HR');
  });

  it('adds an easy warm-up extension', () => {
    const base = renderWorkout({ templateId: 'cycling_threshold', durationMinutes: 60 });
    const extended = renderWorkout({ templateId: 'cycling_threshold', durationMinutes: 60, warmupExtraMin: 8 });
    expect(extended.durationMin).toBe(base.durationMin + 8);
    expect(extended.description).toContain('Extra warm-up');
  });

  it('renders strength as readable session text, not interval syntax', () => {
    const r = renderWorkout({ templateId: 'strength_cycling_a', durationMinutes: 45, indoor: true });
    expect(r.family).toBe('strength');
    expect(r.description).toContain('Back squat');
    expect(r.description).not.toMatch(/^- \d+m \d+%/m);
    expect(r.expectedLoad).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------------------------------- */
/*  Planner                                                                    */
/* -------------------------------------------------------------------------- */

describe('planner', () => {
  const baseReq = {
    startDate: '2026-12-21', // Monday
    weeks: 4,
    primarySport: 'Ride',
    enabledSports: ['Ride', 'Run', 'WeightTraining'],
    goals: [{ kind: 'event' as const, title: 'Spring Gran Fondo', date: '2027-03-14', priority: 'A' as const, sport: 'Ride' }],
    constraints: { maxHardDays: 2, rampRate: 4, restDay: 0, indoorAccess: true },
    currentCtl: 48,
  };

  it('never exceeds 16 weeks and caps larger requests', () => {
    const plan = generatePlan({ ...baseReq, weeks: 24 });
    expect(plan.weeks.length).toBe(16);
    expect(plan.endDate).toBe('2027-04-11'); // 2026-12-21 + 111 days
    expect(plan.alerts.join(' ')).toMatch(/capped at 16/i);
    for (const s of plan.sessions) {
      expect(s.date >= plan.startDate).toBe(true);
      expect(s.date <= plan.endDate).toBe(true);
    }
    const max = generatePlan({ ...baseReq, weeks: 16 });
    expect(max.weeks.length).toBe(16);
    expect(max.sessions.every((s) => s.date <= '2027-04-11')).toBe(true);
  });

  it('generates between 1 and 16 weeks on demand', () => {
    for (const w of [1, 2, 4, 8, 12, 16]) {
      const p = generatePlan({ ...baseReq, weeks: w, goals: [] });
      expect(p.weeks.length).toBe(w);
      expect(p.sessions.length).toBeGreaterThan(0);
      expect(p.endDate).toBe(new Date(Date.UTC(2026, 11, 21 + w * 7 - 1)).toISOString().slice(0, 10));
    }
    expect(() => generatePlan({ ...baseReq, weeks: 0 })).toThrow(RangeError);
  });

  it('respects rest days, availability and fixed sessions', () => {
    const fixed: FixedSession[] = [
      { id: 'sat', title: 'Saturday group ride', sport: 'Ride', weekday: 5, startTime: '09:00', durationMin: 120, intensity: 'hard' },
      { id: 'thu', title: 'Thursday commute', sport: 'Ride', weekday: 3, startTime: '07:30', durationMin: 45, intensity: 'moderate' },
    ];
    const availability = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, available: weekday !== 0, maxMinutes: weekday === 0 ? 0 : weekday === 5 ? 150 : weekday >= 5 ? 90 : weekday === 4 ? 45 : 75 }));
    const plan = generatePlan({ ...baseReq, goals: [], fixedSessions: fixed, availability });
    const daysWithSessions = new Set(plan.sessions.map((s) => s.date));
    expect(plan.sessions.some((s) => s.sport === 'Ride' && s.date >= '2026-12-26')).toBe(true);
    for (const s of plan.sessions) {
      const dow = (new Date(s.date + 'T00:00:00Z').getUTCDay() + 6) % 7;
      expect(dow).not.toBe(0); // rest day never scheduled
      const day = availability.find((a) => a.weekday === dow)!;
      expect(day.available).toBe(true);
      expect(s.durationMin).toBeLessThanOrEqual(day.maxMinutes);
      // no app workout on fixed weekdays
      if (dow === 5 || dow === 3) throw new Error(`Scheduled app session on fixed day: ${s.date} ${s.title}`);
    }
    // fixed sessions must appear as goals/availability constraints only; all generated sessions start at preferred time or reasonable default
    for (const s of plan.sessions) expect(s.startTime).toBeTruthy();
  });

  it('caps hard days per week and avoids back-to-back hard days', () => {
    const plan = generatePlan({ ...baseReq, weeks: 8, goals: [{ kind: 'event', title: 'A race', date: '2027-02-14', priority: 'A' }], constraints: { maxHardDays: 2, rampRate: 4, restDay: 0, indoorAccess: true } });
    const hard = plan.sessions.filter((s) => s.keySession && s.primaryStimulus !== 'long' && ['threshold', 'vo2', 'sweet_spot', 'tempo', 'hills', 'sprints', 'anaerobic', 'torque'].includes(s.primaryStimulus));
    const perWeek = new Map<string, number>();
    for (const s of hard) {
      const mon = new Date(s.date + 'T00:00:00Z');
      const dow = (mon.getUTCDay() + 6) % 7;
      mon.setUTCDate(mon.getUTCDate() - dow);
      const key = mon.toISOString().slice(0, 10);
      perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
    }
    for (const count of perWeek.values()) expect(count).toBeLessThanOrEqual(2);
    const hardDates = new Set(hard.map((s) => s.date));
    for (const s of hard) {
      const prev = new Date(new Date(s.date + 'T00:00:00Z').getTime() - 86_400_000).toISOString().slice(0, 10);
      const next = new Date(new Date(s.date + 'T00:00:00Z').getTime() + 86_400_000).toISOString().slice(0, 10);
      expect(hardDates.has(prev)).toBe(false);
      expect(hardDates.has(next)).toBe(false);
    }
  });

  it('periodizes with base/build/peak/taper and a recovery week every fourth week', () => {
    const plan = generatePlan({ ...baseReq, weeks: 12, goals: [{ kind: 'event', title: 'A race', date: '2027-03-14', priority: 'A' }], constraints: { maxHardDays: 2, rampRate: 4, restDay: 0, indoorAccess: true } });
    const phases = plan.weeks.map((w) => w.phase);
    expect(phases).toContain('base');
    expect(phases).toContain('build');
    expect(phases).toContain('peak');
    expect(phases[phases.length - 1]).toBe('taper');
    expect(phases).toContain('recovery');
    const recovery = plan.weeks.filter((w) => w.isRecoveryWeek);
    expect(recovery.length).toBeGreaterThanOrEqual(1);
    expect(recovery[0].targetLoad).toBeLessThan(plan.weeks.find((w) => w.weekNumber === 3)!.targetLoad);
    const recoveryWeekSessions = plan.sessions.filter((s) => { const w = plan.weeks.find((x) => s.date >= x.startDate && s.date <= new Date(new Date(x.startDate + 'T00:00:00Z').getTime() + 6 * 86_400_000).toISOString().slice(0, 10)); return w?.isRecoveryWeek; });
    expect(recoveryWeekSessions.every((s) => !s.keySession)).toBe(true);
  });

  it('cycles through key stimuli without repeating the same stimulus within 7 days', () => {
    const plan = generatePlan({ ...baseReq, weeks: 6, goals: [], constraints: { maxHardDays: 2, rampRate: 4, restDay: 0, indoorAccess: true } });
    const keys = plan.sessions.filter((s) => s.keySession && s.primaryStimulus !== 'long' && s.family === 'cycling');
    for (let i = 1; i < keys.length; i += 1) {
      const prev = keys[i - 1];
      const cur = keys[i];
      if (cur.primaryStimulus === prev.primaryStimulus) {
        const gap = (new Date(cur.date).getTime() - new Date(prev.date).getTime()) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('makes cycling the flagship while including enabled secondary sports', () => {
    const plan = generatePlan({ ...baseReq, weeks: 6, goals: [] });
    const cycling = plan.sessions.filter((s) => s.family === 'cycling').length;
    const others = plan.sessions.filter((s) => s.family !== 'cycling');
    expect(cycling).toBeGreaterThan(others.length);
    expect(others.some((s) => s.family === 'running')).toBe(true);
    expect(others.some((s) => s.family === 'strength')).toBe(true);
    const rideOnly = generatePlan({ ...baseReq, weeks: 2, goals: [], enabledSports: ['Ride'] });
    expect(rideOnly.sessions.every((s) => s.family === 'cycling')).toBe(true);
  });

  it('supports all sport families as primary', () => {
    for (const sport of ['Run', 'Swim', 'Rowing', 'WeightTraining', 'Hike']) {
      const plan = generatePlan({ ...baseReq, weeks: 3, goals: [], primarySport: sport, enabledSports: [sport] });
      expect(plan.sessions.length).toBeGreaterThan(0);
      expect(plan.sessions.every((s) => s.sport === sport)).toBe(true);
    }
  });

  it('does not generate app sessions when all days are unavailable and alerts', () => {
    const availability = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, available: false, maxMinutes: 0 }));
    const plan = generatePlan({ ...baseReq, weeks: 2, goals: [], availability, fixedSessions: [] });
    expect(plan.sessions.length).toBe(0);
    expect(plan.alerts.join(' ')).toMatch(/No sessions could be scheduled/);
  });

  it('variety guard blocks repeats within 7 days and third occurrence within 21 days', () => {
    const recent = [{ date: '2026-12-21', sport: 'Ride', stimulus: 'threshold' }];
    expect(checkVarietyGuard(recent, { date: '2026-12-24', sport: 'Ride', stimulus: 'threshold' }).allowed).toBe(false);
    expect(checkVarietyGuard(recent, { date: '2026-12-29', sport: 'Ride', stimulus: 'threshold' }).allowed).toBe(true);
    const two = [
      { date: '2026-12-01', sport: 'Ride', stimulus: 'vo2' },
      { date: '2026-12-15', sport: 'Ride', stimulus: 'vo2' },
    ];
    expect(checkVarietyGuard(two, { date: '2026-12-21', sport: 'Ride', stimulus: 'vo2' }).allowed).toBe(false);
    expect(checkVarietyGuard(two, { date: '2026-12-23', sport: 'Ride', stimulus: 'vo2' }).allowed).toBe(true);
    expect(checkVarietyGuard([...two, { date: '2026-12-21', sport: 'Run', stimulus: 'vo2' }], { date: '2026-12-22', sport: 'Run', stimulus: 'vo2' }).allowed).toBe(false);
    expect(checkVarietyGuard(recent, { date: '2026-12-21', sport: 'Ride', stimulus: 'race_sim' }).allowed).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/*  Readiness                                                                  */
/* -------------------------------------------------------------------------- */

describe('readiness', () => {
  const today = '2026-12-19';

  it('gives a green score when signals are at or above baseline', () => {
    const history = makeHistory(40, today, { hrv: 68, rhr: 50, sleepH: 7.8, sleepScore: 84, ctl: 56, atl: 52, ramp: 4 });
    const r = computeReadiness({ date: today, history });
    expect(r.score).not.toBeNull();
    expect(r.score!).toBeGreaterThanOrEqual(55);
    expect(['green', 'amber']).toContain(r.status);
    expect(r.confidence).toBe('high');
    expect(r.drivers.length).toBeGreaterThan(0);
    expect(r.components.hrv).not.toBeNull();
  });

  it('flags low HRV, high resting HR and poor sleep as negative', () => {
    const good = computeReadiness({ date: today, history: makeHistory(40, today, { hrv: 68, rhr: 49, sleepH: 8, sleepScore: 86, ctl: 55, atl: 50, ramp: 3 }) });
    const bad = computeReadiness({ date: today, history: makeHistory(40, today, { hrv: 46, rhr: 61, sleepH: 4.8, sleepScore: 44, ctl: 52, atl: 78, ramp: 9 }) });
    expect(bad.score!).toBeLessThan(good.score! - 20);
    expect(bad.status).toBe('red');
    expect(bad.actionCeiling).toBe('rest');
    expect(bad.drivers.some((d) => d.direction === 'negative')).toBe(true);
  });

  it('handles missing data without penalising and asks for a check-in below two groups', () => {
    const r = computeReadiness({ date: today, history: [] });
    expect(r.score).toBeNull();
    expect(r.status).toBe('checkin');
    expect(r.confidence).toBe('none');
    expect(r.actionCeiling).toBe('cap');
    const sparse = [{ date: today, hrv: 60 }];
    expect(computeReadiness({ date: today, history: sparse }).status).toBe('checkin');
  });

  it('uses a full check-in to produce a low-confidence score even without wearables', () => {
    const r = computeReadiness({ date: today, history: [], checkin: { sleepQuality: 4, energy: 4, soreness: 1, stress: 2 } });
    expect(r.score).not.toBeNull();
    expect(r.confidence).toBe('low');
    expect(r.status).toBe('green');
    const poor = computeReadiness({ date: today, history: [], checkin: { sleepQuality: 1, energy: 1, soreness: 4, stress: 4 } });
    expect(poor.score!).toBeLessThan(r.score!);
  });

  it('forces red/rest for illness or pain flags', () => {
    const history = makeHistory(40, today, { hrv: 68, rhr: 49, sleepH: 8, sleepScore: 86 });
    const ill = computeReadiness({ date: today, history, checkin: { illness: true } });
    expect(ill.status).toBe('red');
    expect(ill.actionCeiling).toBe('rest');
    expect(ill.flags).toContain('illness');
    const pain = computeReadiness({ date: today, history, checkin: { pain: true } });
    expect(pain.status).toBe('red');
    expect(pain.flags).toContain('pain');
  });

  it('applies manual overrides while preserving the underlying score', () => {
    const history = makeHistory(40, today, { hrv: 46, rhr: 61, sleepH: 4.8, sleepScore: 44 });
    const base = computeReadiness({ date: today, history });
    const overridden = computeReadiness({ date: today, history, override: 'green', overrideReason: 'felt great' });
    expect(overridden.score).toBe(base.score);
    expect(overridden.status).toBe('green');
    expect(overridden.actionCeiling).toBe('proceed');
    expect(overridden.flags.some((f) => f.startsWith('override_'))).toBe(true);
    expect(overridden.summary).toMatch(/Manual override/);
  });

  it('maps scores to green/amber/red thresholds', () => {
    expect(scoreToStatus(70)).toBe('green');
    expect(scoreToStatus(69)).toBe('amber');
    expect(scoreToStatus(45)).toBe('amber');
    expect(scoreToStatus(44)).toBe('red');
    expect(scoreToStatus(null)).toBe('checkin');
  });
});

/* -------------------------------------------------------------------------- */
/*  WeatherAdjustments                                                         */
/* -------------------------------------------------------------------------- */

describe('WeatherAdjustments', () => {
  const day = '2026-12-22';

  it('does not adjust indoor sessions', () => {
    const ev = evaluateWeather({ session: { ...activeCtx, indoor: true }, slots: [slot(day, '18:00', 38, { storm: true })] });
    expect(ev.level).toBe(0);
    expect(ev.action).toBe('none');
  });

  it('returns no adjustment when there is no forecast data', () => {
    const ev = evaluateWeather({ session: activeCtx, slots: [] });
    expect(ev.action).toBe('none');
    expect(ev.level).toBe(0);
  });

  it('handles heat level 1 with warm-up extension and a 5% cap', () => {
    const ev = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 29)] });
    expect(ev.level).toBe(1);
    expect(ev.hazard).toBe('heat');
    expect(ev.action).toBe('warmup_extend');
    expect(ev.weatherFactor).toBeCloseTo(0.95, 2);
    expect(ev.rules.some((r) => r.startsWith('heat_l1'))).toBe(true);
  });

  it('prefers an indoor variant for heat level 2 when indoor access exists, and offers a cooler slot', () => {
    const ev = evaluateWeather({
      session: activeCtx,
      slots: [slot(day, '18:00', 33), slot(day, '06:00', 24)],
    });
    expect(ev.level).toBe(2);
    expect(ev.action).toBe('indoor_variant');
    expect(ev.alternativeSlot?.time).toBe('06:00');
    expect(ev.allowedActions).toContain('time_shift');
  });

  it('uses time_shift to a cooler slot when no indoor access exists, else downgrades', () => {
    const withAlt = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 33), slot(day, '06:00', 23)] });
    expect(withAlt.action).toBe('time_shift');
    expect(withAlt.alternativeSlot?.time).toBe('06:00');
    const noAlt = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 34)] });
    expect(noAlt.action).toBe('downgrade_endurance');
  });

  it('rests for feels-like >= 36 with no indoor access', () => {
    const ev = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 37)] });
    expect(ev.action).toBe('rest');
    expect(ev.level).toBe(3);
  });

  it('cold, wind and rain follow the threshold rules', () => {
    expect(evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 3)] }).action).toBe('warmup_extend');
    expect(evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', -1)] }).action).toBe('indoor_variant');
    const noIndoorCold = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', -1)] });
    expect(noIndoorCold.action).toBe('downgrade_endurance');
    expect(evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 15, { windKmh: 32, gustKmh: 46 })] }).action).toBe('advisory');
    const strongWindNoIndoor = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 15, { windKmh: 46, gustKmh: 65 })] });
    expect(strongWindNoIndoor.action).toBe('downgrade_endurance');
    const heavyRain = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 15, { rainMm: 8, precipProbabilityPct: 90, condition: 'heavy rain' })] });
    expect(heavyRain.action).toBe('indoor_variant');
    expect(heavyRain.hazard).toBe('rain');
  });

  it('hard storm/lightning and ice rules are never relaxed by sensitivity', () => {
    for (const sensitivity of ['low', 'standard', 'high'] as const) {
      const storm = evaluateWeather({ session: { ...activeCtx, indoorAccess: true }, slots: [slot(day, '18:00', 15, { storm: true, condition: 'thunderstorm' })], sensitivity });
      expect(storm.level).toBe(3);
      expect(storm.action).toBe('indoor_variant');
      const noIndoor = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 15, { storm: true })], sensitivity });
      expect(noIndoor.action).toBe('rest');
      const ice = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 2, { snow: true, condition: 'snow' })], sensitivity });
      expect(ice.action).toBe('rest');
    }
  });

  it('most restrictive hazard wins when several apply', () => {
    const ev = evaluateWeather({ session: { ...activeCtx, indoorAccess: true }, slots: [slot(day, '18:00', 33, { windKmh: 50, gustKmh: 70 })] });
    expect(ev.level).toBe(2);
    expect(ev.hazards).toEqual(expect.arrayContaining(['heat', 'wind']));
    expect(ev.action).toBe('indoor_variant'); // with indoor access; no safer slot
    const noIndoor = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 33, { storm: true })] });
    expect(noIndoor.action).toBe('rest');
    expect(noIndoor.level).toBe(3);
  });

  it('fixed or locked sessions receive an advisory only and are never moved/edited', () => {
    const fixed = evaluateWeather({ session: { ...activeCtx, isFixed: true }, slots: [slot(day, '18:00', 34)] });
    expect(fixed.level).toBe(2);
    expect(fixed.action).toBe('advisory');
    expect(fixed.reason).toMatch(/fixed|locked/i);
    const locked = evaluateWeather({ session: { ...activeCtx, locked: true }, slots: [slot(day, '18:00', 15, { storm: true })] });
    expect(locked.action).toBe('advisory');
  });

  it('other/mixed sports get advisory only', () => {
    const ev = evaluateWeather({ session: { ...activeCtx, sport: 'Yoga' }, slots: [slot(day, '18:00', 37)] });
    expect(ev.level).toBe(3);
    expect(ev.action).toBe('advisory');
  });

  it('manual weather tags replace the forecast and use the same engine', () => {
    const hot = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 15)], manualTags: ['hot'] });
    expect(hot.action).toBe('warmup_extend');
    expect(hot.rules).toContain('manual:hot');
    const ok = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 38, { storm: true })], manualTags: ['ok'] });
    expect(ok.level).toBe(0);
    expect(ok.action).toBe('none');
    const storm = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [], manualTags: ['storm'] });
    expect(storm.action).toBe('rest');
  });

  it('adjusts the sensitivity thresholds for heat and cold', () => {
    const standard = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 29)] });
    const low = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 29)], sensitivity: 'low' });
    const high = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 29)], sensitivity: 'high' });
    expect(standard.level).toBe(1);
    expect(low.level).toBe(0);
    expect(high.level).toBe(2);
    const coldStd = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 5)] });
    const coldLow = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 5)], sensitivity: 'low' });
    expect(coldStd.level).toBe(1);
    expect(coldLow.level).toBe(0);
  });

  it('handles daily-only forecasts conservatively with medium confidence', () => {
    const daily: WeatherSlot = { date: day, tempC: 33, feelsLikeC: 35, windKmh: 10, gustKmh: 15, rainMm: 0, precision: 'daily' };
    const ev = evaluateWeather({ session: activeCtx, slots: [daily] });
    expect(ev.level).toBe(2);
    expect(ev.confidence).toBe('medium');
    expect(ev.slot?.precision).toBe('daily');
  });

  describe('applyWeatherToDraft', () => {
    const baseDraft = (): PlannedSessionDraft => {
      const r = renderWorkout({ templateId: 'cycling_threshold', durationMinutes: 60 });
      return {
        date: day, startTime: '18:00', sport: 'Ride', family: 'cycling', templateId: r.templateId, variantMinutes: 60, indoor: false,
        title: r.title, purpose: r.purpose, cues: r.cues, why: r.why, successCriterion: r.successCriterion, description: r.description,
        steps: r.steps, durationMin: r.durationMin, expectedLoad: r.expectedLoad, primaryStimulus: r.primaryStimulus, keySession: true, phase: 'build',
      };
    };

    it('extends warm-up and caps intensity for heat level 1', () => {
      const ev = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 29)] });
      const adjusted = applyWeatherToDraft(baseDraft(), ev)!;
      expect(adjusted.weatherAdjusted).toBe(true);
      expect(adjusted.durationMin).toBe(68);
      expect(adjusted.description).toContain('Extra warm-up');
      expect(adjusted.description).toContain('90-97%');
      expect(adjusted.cues.join(' ')).toMatch(/Weather:/);
    });

    it('uses the indoor variant for heat level 2 and keeps the stimulus', () => {
      const ev = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 33)] });
      const adjusted = applyWeatherToDraft(baseDraft(), ev)!;
      expect(adjusted.indoor).toBe(true);
      expect(adjusted.title).toMatch(/Indoor/);
      expect(adjusted.templateId).toBe('cycling_threshold');
      expect(adjusted.weatherAdjusted).toBe(true);
    });

    it('shifts time without re-rendering when a safer slot exists', () => {
      const ev = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 33), slot(day, '06:00', 23)] });
      expect(ev.action).toBe('time_shift');
      const adjusted = applyWeatherToDraft(baseDraft(), ev)!;
      expect(adjusted.startTime).toBe('06:00');
      expect(adjusted.templateId).toBe('cycling_threshold');
    });

    it('downgrades to endurance when there is no indoor access or safer slot', () => {
      const ev = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 34)] });
      const adjusted = applyWeatherToDraft(baseDraft(), ev)!;
      expect(adjusted.primaryStimulus).not.toBe('threshold');
      expect(adjusted.keySession).toBe(false);
      expect(adjusted.weatherAdjusted).toBe(true);
      expect(adjusted.title).toMatch(/Endurance/i);
    });

    it('returns null for rest and leaves advisory drafts content-identical', () => {
      const rest = evaluateWeather({ session: { ...activeCtx, indoorAccess: false }, slots: [slot(day, '18:00', 37)] });
      expect(rest.action).toBe('rest');
      expect(applyWeatherToDraft(baseDraft(), rest)).toBeNull();
      const advisory = evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 15, { windKmh: 32, gustKmh: 46 })] });
      const unchanged = applyWeatherToDraft(baseDraft(), advisory)!;
      expect(unchanged.description).toBe(baseDraft().description);
      expect(unchanged.weatherAdjusted).toBeUndefined();
    });

    it('downgrades extreme heat indoor sessions to a short easy indoor session', () => {
      const ev: WeatherEvaluation = { ...evaluateWeather({ session: activeCtx, slots: [slot(day, '18:00', 37)] }), action: 'indoor_variant', level: 3 };
      const adjusted = applyWeatherToDraft(baseDraft(), ev)!;
      expect(adjusted.indoor).toBe(true);
      expect(adjusted.keySession).toBe(false);
      expect(adjusted.durationMin).toBeLessThanOrEqual(45);
    });
  });
});

/* -------------------------------------------------------------------------- */
/*  Feedback                                                                   */
/* -------------------------------------------------------------------------- */

describe('feedbackEffect', () => {
  it('holds without feedback', () => {
    expect(feedbackEffect(undefined).progression).toBe('hold');
    expect(feedbackEffect(undefined).blockIntensity).toBe(false);
  });
  it('blocks intensity and reduces progression on pain', () => {
    const e = feedbackEffect({ completion: 'full', rpe: 6, feel: 'ok', pain: true });
    expect(e.blockIntensity).toBe(true);
    expect(e.progression).toBe('reduce');
  });
  it('reduces on very hard or bad-feeling sessions', () => {
    expect(feedbackEffect({ completion: 'full', rpe: 9, feel: 'ok' }).progression).toBe('reduce');
    expect(feedbackEffect({ completion: 'full', rpe: 6, feel: 'bad' }).progression).toBe('reduce');
    expect(feedbackEffect({ completion: 'missed', rpe: 8, feel: 'bad' }).progression).toBe('reduce');
  });
  it('holds on partial or demanding sessions', () => {
    expect(feedbackEffect({ completion: 'partial', rpe: 6, feel: 'ok' }).progression).toBe('hold');
    expect(feedbackEffect({ completion: 'full', rpe: 8, feel: 'ok' }).progression).toBe('hold');
    expect(feedbackEffect({ completion: 'missed', rpe: 5, feel: 'ok' }).progression).toBe('hold');
  });
  it('advances only when completed fully, felt good and RPE was controlled', () => {
    expect(feedbackEffect({ completion: 'full', rpe: 5, feel: 'good' }).progression).toBe('advance');
    expect(feedbackEffect({ completion: 'partial', rpe: 5, feel: 'good' }).progression).toBe('hold');
    expect(feedbackEffect({ completion: 'full', rpe: 7, feel: 'good' }).progression).toBe('hold');
  });
});
