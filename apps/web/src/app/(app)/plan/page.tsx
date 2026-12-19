import Link from 'next/link';
import {
  deletePlannedWorkoutAction,
  dismissWeatherAction,
  applyWeatherAction,
  fitWorkoutTimeAction,
  generatePlanAction,
  publishAllDraftsAction,
  publishOneAction,
  publishSelectedAction,
  toggleLockWorkoutAction,
  unpublishWorkoutAction,
} from '@/actions/coach';
import { IconArrow, IconCheck, IconLock, IconPlus, IconSpark, IconWeather } from '@/components/Icons';
import { all, addDays, getJsonState, getState, localDateString, mondayOf, weekdayMon0 } from '@/lib/db';
import {
  getActivePlanWindow,
  getExternalEvents,
  getFixedOccurrences,
  getPlanMacro,
  getPlannedRange,
  getRecentWorkoutsWithActivities,
  defaultPlanStart,
  type PlanMacro,
  type PublishResult,
} from '@/lib/plan-service';
import { getSettings, startTimeForDate, WEEKDAY_NAMES, type AppSettings } from '@/lib/settings';
import { getForecastWindow, getSelectedLocation, getWeatherDisplayForDate, getWeatherProposalsByWorkout, type ActiveWeatherProposal } from '@/lib/weather-service';
import { isIntervalsConnected } from '@/lib/intervals-service';
import { fmtDate, fmtDuration, fmtTemp, pct, timeAgo, titleCase } from '@/lib/format';
import type { FixedOccurrence } from '@/lib/plan-service';
import type { PlannedWorkoutRow } from '@/lib/types';
import type { ExternalEventItem } from '@/lib/plan-service';

export const dynamic = 'force-dynamic';

interface DayItem {
  kind: 'planned' | 'fixed' | 'race';
  date: string;
  time: string | null;
  title: string;
  sport: string;
  durationMin: number | null;
  key: boolean;
  status: string;
  weather: boolean;
  intent: string;
}

const PHASE_COLORS: Record<string, string> = {
  base: 'cyan',
  build: 'lime',
  peak: 'amber',
  taper: 'violet',
  recovery: 'green',
};

function phaseBadge(phase: string) {
  return PHASE_COLORS[phase] ?? '';
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ generated?: string }> }) {
  const params = await searchParams;
  const today = localDateString();
  const settings = getSettings();
  const connected = isIntervalsConnected();
  const planWindow = getActivePlanWindow();
  const macro: PlanMacro = getPlanMacro(planWindow);
  const planError = getState('plan_error');
  const lastPublish = getJsonState<PublishResult | null>('last_publish_result', null);
  const forecast = getForecastWindow();
  const location = getSelectedLocation(settings);

  const thisMonday = mondayOf(today);
  const rangeStart = addDays(thisMonday, -7);
  const rangeEnd = addDays(thisMonday, 16 * 7 - 1);
  const planned = getPlannedRange(rangeStart, rangeEnd);
  const fixed = getFixedOccurrences(thisMonday, rangeEnd);
  const external = getExternalEvents(thisMonday, rangeEnd);
  const proposals = getWeatherProposalsByWorkout();

  // Weeks to display: current week + next, plus every week that has an item, capped at 16 weeks from this week.
  const weekStarts = new Set<string>([thisMonday, addDays(thisMonday, 7)]);
  for (const item of [...planned, ...fixed, ...external]) {
    const ws = mondayOf(item.date);
    if (ws >= thisMonday && ws < addDays(thisMonday, 16 * 7)) weekStarts.add(ws);
  }
  if (planWindow) {
    const plannedEndWeek = mondayOf(addDays(planWindow.start_date, planWindow.weeks * 7 - 1));
    if (plannedEndWeek >= thisMonday && plannedEndWeek < addDays(thisMonday, 16 * 7)) weekStarts.add(plannedEndWeek);
  }
  const weeks = Array.from(weekStarts).sort();
  const drafts = planned.filter((p) => p.status === 'draft');
  const macroByStart = new Map(macro.weeks.map((w) => [w.startDate, w]));
  const macroByNum = new Map(macro.weeks.map((w) => [w.weekNumber, w]));

  // Build calendar map
  const itemsByDate = new Map<string, DayItem[]>();
  const push = (it: DayItem) => {
    const arr = itemsByDate.get(it.date) ?? [];
    arr.push(it);
    itemsByDate.set(it.date, arr);
  };
  for (const p of planned) {
    const prop = proposals.get(p.id);
    push({
      kind: 'planned', date: p.date, time: p.start_time, title: p.title, sport: p.sport, durationMin: p.duration_min,
      key: Boolean(p.key_session), status: p.status, weather: Boolean(prop), intent: p.primary_stimulus ?? '',
    });
  }
  for (const f of fixed) {
    push({ kind: 'fixed', date: f.date, time: f.startTime, title: f.title, sport: f.sport, durationMin: f.durationMin, key: f.intensity === 'hard', status: 'fixed', weather: false, intent: f.intensity });
  }
  for (const e of external) {
    push({ kind: 'race', date: e.date, time: null, title: e.name, sport: e.type ?? '', durationMin: null, key: e.category.startsWith('RACE_A'), status: e.category, weather: false, intent: e.category });
  }
  for (const arr of itemsByDate.values()) {
    arr.sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
  }

  // Past / completed items for quick reference on this page
  const recentCompleted = getRecentWorkoutsWithActivities(8).filter((w) => w.status === 'completed');

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Training plan</div>
          <h1 className="page-title">Plan the coming weeks</h1>
          <p className="page-sub">
            Up to <strong>16 weeks</strong> ahead. Drafts stay local until you approve them. Every write to Intervals.icu is manual — weather, chat and roll-forward never publish for you.
          </p>
        </div>
        <div className="top-actions">
          <Link href="/settings" className="btn btn-sm">Sync &amp; connections</Link>
        </div>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        {params.generated && !planError ? <div className="notice ok">Draft plan generated. Review the sessions and weather flags below, then approve what you want to publish.</div> : null}
        {planError ? <div className="notice err">Plan generation failed: {planError}</div> : null}
        {lastPublish ? (
          <div className={`notice ${lastPublish.failed ? 'warn' : 'ok'}`}>
            {lastPublish.published > 0 ? `${lastPublish.published} session${lastPublish.published === 1 ? '' : 's'} published to Intervals.icu after your approval.` : ''}
            {lastPublish.failed > 0 ? ` ${lastPublish.failed} failed. ${lastPublish.errors.join(' · ')}` : ''}
            {lastPublish.published === 0 && lastPublish.failed === 0 ? 'Nothing was published.' : ''}
          </div>
        ) : null}
        {!connected ? (
          <div className="notice warn">
            Intervals.icu is not connected yet. <Link href="/settings" className="strong" style={{ textDecoration: 'underline' }}>Connect in Settings</Link> to generate a plan with your zones and calendar.
          </div>
        ) : null}

        {/* Generator + weather strip */}
        <div className="grid cols-2">
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Generate a draft plan</div>
                <div className="card-sub">Deterministic engine + optional AI copy. Pick any horizon from 1 to 16 weeks; max 16 is enforced everywhere.</div>
              </div>
              <span className="badge lime">Hard cap 16 weeks</span>
            </div>
            <form action={generatePlanAction} className="row wrap" style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: '1 1 160px' }}>
                <label className="label" htmlFor="start_date">Start date</label>
                <input className="input" id="start_date" name="start_date" type="date" defaultValue={planWindow?.start_date ?? defaultPlanStart(today)} min={addDays(today, -7)} max={addDays(today, 21)} />
              </div>
              <div className="field" style={{ flex: '1 1 120px' }}>
                <label className="label" htmlFor="weeks">Weeks (1–16)</label>
                <input className="input" id="weeks" name="weeks" type="number" min={1} max={16} defaultValue={planWindow?.weeks ?? settings.horizonWeeks} />
              </div>
              <button className="btn btn-primary" type="submit" disabled={!connected}><IconSpark size={15} /> Generate drafts</button>
            </form>
            <p className="tiny faint mt-8">
              Generating replaces unlocked drafts and keeps published, completed and locked sessions as constraints. It never deletes anything on Intervals.icu. Fixed sessions in the calendar are always respected.
            </p>
            {drafts.length > 0 ? (
              <form action={publishAllDraftsAction} className="mt-12">
                <button className="btn" type="submit"><IconCheck size={15} /> Approve &amp; publish all {drafts.length} draft{drafts.length === 1 ? '' : 's'}</button>
              </form>
            ) : null}
          </section>

          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title"><IconWeather size={16} /> Weather outlook</div>
                <div className="card-sub">Forecast from Intervals.icu; only days inside the forecast window can be adjusted automatically. Manual tags always work.</div>
              </div>
              <span className={`badge ${location ? 'cyan' : 'amber'}`}>{location ? location.label ?? location.location ?? 'Location' : 'No forecast location'}</span>
            </div>
            {location ? (
              <>
                <div className="stack-sm">
                  {forecast.start && forecast.end ? (
                    <div className="small muted">
                      Forecast window: <strong className="c-cyan">{fmtDate(forecast.start, { weekday: 'short', day: 'numeric', month: 'short' })}</strong> → <strong className="c-cyan">{fmtDate(forecast.end, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
                      {forecast.fetchedAt ? ` · fetched ${timeAgo(forecast.fetchedAt)}` : ''}
                    </div>
                  ) : null}
                  <div className="weather-forecast">
                    {Array.from({ length: Math.min(6, Math.max(0, forecast.start && forecast.end ? 6 : 0)) }, (_, i) => {
                      const d = addDays(today, i);
                      const w = getWeatherDisplayForDate(d, settings);
                      if (!w) return null;
                      return (
                        <div key={d} className="weather-day">
                          <div className="weather-day-label">{fmtDate(d, { weekday: 'short' })} {fmtDate(d, { day: 'numeric', month: 'short' })}</div>
                          <div className="weather-day-temp">{fmtTemp(w.feelsLikeC ?? w.tempC, settings.unitTemp)}</div>
                          <div className="weather-day-note">{w.condition ?? `${Math.round(w.windKmh ?? 0)} km/h`}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="notice info">
                No forecast location found in Intervals.icu. Add one in Intervals.icu weather settings and sync, or use the manual weather tags on Today.
              </div>
            )}
            <div className="row wrap mt-12">
              <Link href="/" className="btn btn-sm"><IconWeather size={14} /> Today&apos;s weather &amp; adaptation</Link>
              <Link href="/settings#weather" className="btn btn-sm btn-ghost">Weather settings</Link>
            </div>
          </section>
        </div>

        {/* Macro plan */}
        {planWindow && macro.weeks.length > 0 ? (
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Macro plan · {planWindow.weeks} week{planWindow.weeks === 1 ? '' : 's'} from {fmtDate(planWindow.start_date, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div className="card-sub">Phases, target load and key sessions. {planWindow.weeks >= 16 ? '16-week hard cap reached.' : `Plan ends ${fmtDate(addDays(planWindow.start_date, planWindow.weeks * 7 - 1), { day: 'numeric', month: 'short' })}.`}</div>
              </div>
              <span className="badge cyan">{macro.weeks.length} weeks</span>
            </div>
            {macro.alerts?.length ? (
              <div className="notice info" style={{ marginBottom: 12 }}>
                {macro.alerts.slice(0, 4).map((a, i) => <div key={i}>• {a}</div>)}
              </div>
            ) : null}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))', gap: 9 }}>
              {macro.weeks.map((w) => (
                <div key={w.weekNumber} className="stat" title={w.focus}>
                  <div className="row between">
                    <span className="stat-label">Week {w.weekNumber}</span>
                    <span className={`badge ${phaseBadge(w.phase)}`} style={{ fontSize: 10, padding: '2px 6px' }}>{w.phase}</span>
                  </div>
                  <div className="stat-value" style={{ fontSize: 19 }}>{Math.round(w.targetLoad)}<span className="muted" style={{ fontSize: 11, fontWeight: 500 }}> load</span></div>
                  <div className="stat-note">{w.targetHours ? `${w.targetHours.toFixed(1)} h` : `${w.focus}`}</div>
                  <div className="bar-track mt-8"><div className="bar-fill" style={{ width: `${Math.min(100, pct(w.targetLoad, Math.max(...macro.weeks.map((x) => x.targetLoad), 1)))}%` }} /></div>
                  <div className="tiny muted mt-8" style={{ minHeight: 30 }}>{w.keyStimuli?.slice(0, 3).map((s) => titleCase(s)).join(' · ') || w.focus}</div>
                </div>
              ))}
            </div>
            <p className="tiny faint mt-12">Weeks after the current horizon show planned load, not fixed workouts. Target CTL is a projection, not a guarantee — it is recalculated every time you generate a plan.</p>
          </section>
        ) : null}

        {/* Calendar */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title">Calendar</div>
              <div className="card-sub">Current week and planned weeks. {planned.length} app session{planned.length === 1 ? '' : 's'}, {fixed.length} fixed block{fixed.length === 1 ? '' : 's'}, {external.length} Intervals.icu event{external.length === 1 ? '' : 's'} in view.</div>
            </div>
            <div className="row wrap tiny muted">
              <span><span className="dot" style={{ display: 'inline-block', background: 'var(--lime)', marginRight: 4 }} />Key</span>
              <span><span className="dot" style={{ display: 'inline-block', background: 'var(--cyan)', marginRight: 4 }} />Support</span>
              <span><span className="dot" style={{ display: 'inline-block', background: 'var(--violet)', marginRight: 4 }} />Fixed</span>
              <span><span className="dot" style={{ display: 'inline-block', background: 'var(--amber)', marginRight: 4 }} />Race / weather</span>
            </div>
          </div>
          {weeks.map((ws) => {
            const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
            const matchMacro = macroByStart.get(ws) ?? macroByNum.get(macro.weeks.find((w) => w.startDate === ws)?.weekNumber ?? -1);
            const weekPlanned = planned.filter((p) => mondayOf(p.date) === ws);
            const weekLoad = weekPlanned.reduce((n, p) => n + (p.expected_load ?? 0), 0);
            return (
              <div key={ws} className="week-block">
                <div className="week-head">
                  <div className="row wrap">
                    <div className="week-title">Week of {fmtDate(ws, { day: 'numeric', month: 'short' })}</div>
                    {matchMacro ? <span className={`badge ${phaseBadge(matchMacro.phase)}`}>{matchMacro.phase} · {matchMacro.focus}</span> : null}
                    {matchMacro?.isRecoveryWeek ? <span className="badge green">Recovery week</span> : null}
                  </div>
                  <div className="tiny muted">{matchMacro ? `Target ${Math.round(matchMacro.targetLoad)} load · ${matchMacro.targetHours.toFixed(1)} h` : 'Outside macro plan'} {weekPlanned.length ? `· ${weekPlanned.length} session${weekPlanned.length === 1 ? '' : 's'} (${Math.round(weekLoad)} est. load)` : ''}</div>
                </div>
                <div className="week-grid">
                  {days.map((d) => {
                    const items = itemsByDate.get(d) ?? [];
                    const w = getWeatherDisplayForDate(d, settings);
                    const isToday = d === today;
                    return (
                      <div key={d} className={`day-tile${isToday ? ' today' : ''}`}>
                        <div className="day-tile-head">
                          <span>{WEEKDAY_NAMES[weekdayMon0(d)].slice(0, 3)}</span>
                          <span className="row" style={{ gap: 5 }}>
                            {w ? <span title={w.condition ?? ''}>{fmtTemp(w.feelsLikeC ?? w.tempC, settings.unitTemp)}</span> : null}
                            <span className="day-num">{Number(d.slice(8, 10))}</span>
                          </span>
                        </div>
                        {items.length === 0 ? <div className="tiny faint" style={{ marginTop: 'auto' }}>Rest / open</div> : null}
                        {items.map((it, idx) => (
                          <div key={`${it.kind}-${idx}`} className={`mini-session ${it.kind === 'fixed' ? 'fixed' : it.kind === 'race' ? 'race' : it.key ? 'key' : ''}${it.weather ? ' weather' : ''}`} title={`${it.title} — ${titleCase(it.intent)}`}>
                            <div className="mini-session-title">
                              {it.weather ? <span title="Weather proposal" style={{ display: 'inline-flex' }}><IconWeather size={11} /></span> : null}
                              {it.kind === 'fixed' ? <span title="Fixed & locked" style={{ display: 'inline-flex' }}><IconLock size={11} /></span> : null}
                              <span>{it.title}</span>
                            </div>
                            <div className="mini-session-meta">
                              {it.time ? `${it.time} · ` : ''}{it.durationMin ? fmtDuration(it.durationMin) : titleCase(it.intent)}
                              {it.kind === 'planned' ? ` · ${it.status}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* Fixed sessions summary */}
        {fixed.length > 0 ? (
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title"><IconLock size={15} /> Fixed sessions in view</div>
                <div className="card-sub">Locked and never moved or edited by the planner, weather rules or chat. They count toward load and hard-day budgets.</div>
              </div>
              <Link href="/goals" className="btn btn-sm">Manage fixed sessions</Link>
            </div>
            <div className="row wrap">
              {fixed.slice(0, 10).map((f: FixedOccurrence) => (
                <div key={`${f.id}-${f.date}`} className="badge violet" style={{ padding: '6px 10px' }}>
                  <IconLock size={12} /> {fmtDate(f.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {f.startTime ? `${f.startTime} · ` : ''}{f.title} · {fmtDuration(f.durationMin)}
                </div>
              ))}
              {fixed.length > 10 ? <span className="tiny muted">+{fixed.length - 10} more blocks</span> : null}
            </div>
          </section>
        ) : null}

        {/* Detailed sessions by week */}
        {weeks.map((ws) => {
          const weekPlanned = planned.filter((p) => mondayOf(p.date) === ws);
          if (!weekPlanned.length) return null;
          const matchMacro = macro.weeks.find((w) => w.startDate === ws);
          return (
            <section key={ws} className="card card-pad">
              <div className="card-head">
                <div>
                  <div className="card-title">Sessions · week of {fmtDate(ws, { day: 'numeric', month: 'short' })}</div>
                  <div className="card-sub">{matchMacro ? `${titleCase(matchMacro.phase)} phase — ${matchMacro.focus}` : 'Review, lock and approve each session individually.'}</div>
                </div>
                <span className="badge">{weekPlanned.length} app session{weekPlanned.length === 1 ? '' : 's'}</span>
              </div>
              <div className="stack">
                {weekPlanned.map((p) => (
                  <PlannedCard key={p.id} p={p} proposal={proposals.get(p.id)} settings={settings} />
                ))}
              </div>
            </section>
          );
        })}

        {planned.length === 0 && connected ? (
          <div className="empty">
            No sessions planned yet. Choose a horizon from 1 to 16 weeks above and click <strong>Generate drafts</strong>. You can also tune <Link href="/goals" className="c-lime" style={{ textDecoration: 'underline' }}>availability, goals and fixed sessions</Link> first.
          </div>
        ) : null}

        {recentCompleted.length > 0 ? (
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Recently completed</div>
                <div className="card-sub">Synced from Intervals.icu. Log a 15-second feedback survey in History so the next plan learns from it.</div>
              </div>
              <Link href="/history" className="btn btn-sm">Open history <IconArrow size={14} /></Link>
            </div>
            <div className="row wrap">
              {recentCompleted.map((w) => (
                <div key={w.id} className="badge green" style={{ padding: '6px 10px' }}>
                  <IconCheck size={12} /> {fmtDate(w.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {w.title} {w.activity_load ? `· load ${Math.round(w.activity_load)}` : ''}
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

function PlannedCard({ p, proposal, settings }: { p: PlannedWorkoutRow; proposal?: ActiveWeatherProposal; settings: AppSettings }) {
  let cues: string[] = [];
  try { cues = JSON.parse(p.cues_json ?? '[]'); } catch { /* ignore */ }
  const statusBadge =
    p.status === 'draft' ? <span className="badge amber">Draft · not on Intervals.icu</span> :
    p.status === 'published' ? <span className="badge green"><IconCheck size={11} /> Published</span> :
    p.status === 'completed' ? <span className="badge green"><IconCheck size={11} /> Completed</span> :
    p.status === 'skipped' ? <span className="badge red">Skipped</span> :
    <span className="badge">{titleCase(p.status)}</span>;
  const displayTime = p.start_time ?? startTimeForDate(p.date, settings, weekdayMon0(p.date));
  const canPublish = p.status === 'draft';
  const canUnpublish = p.status === 'published';
  const canDelete = p.status === 'draft' || p.status === 'skipped';
  return (
    <div className={`workout-card ${p.key_session ? 'key' : ''}${p.status === 'skipped' ? ' rest' : ''}${proposal ? ' amber' : ''}`}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="row wrap" style={{ gap: 7 }}>
          <span className="strong">{fmtDate(p.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <span className="muted small">{displayTime}</span>
          {statusBadge}
          {p.locked ? <span className="badge violet"><IconLock size={11} /> Locked</span> : null}
          {p.indoor ? <span className="badge cyan">Indoor</span> : null}
          {p.weather_adjusted ? <span className="badge amber">Weather-adjusted</span> : null}
          {p.key_session ? <span className="badge lime">Key session</span> : null}
        </div>
        <div className="workout-title" style={{ marginTop: 7 }}>{p.title}</div>
        <div className="workout-meta">
          <span className="badge">{p.sport}</span>
          <span>{fmtDuration(p.duration_min)}</span>
          {p.expected_load ? <span>≈ {Math.round(p.expected_load)} load</span> : null}
          {p.primary_stimulus ? <span>{titleCase(p.primary_stimulus)}</span> : null}
          {p.phase ? <span>{titleCase(p.phase)}</span> : null}
        </div>
        {p.purpose ? <div className="workout-purpose">{p.purpose}</div> : null}
        {p.weather_note ? <div className="notice warn mt-8" style={{ padding: '8px 10px' }}><strong>Weather note:</strong> {p.weather_note}</div> : null}

        {proposal?.evaluation ? (
          <div className="notice warn mt-12">
            <div className="row between wrap" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: '1 1 280px' }}>
                <div className="strong"><IconWeather size={14} /> {proposal.evaluation.headline || `Weather level ${proposal.evaluation.level}`} <span className="badge amber" style={{ marginLeft: 6 }}>{titleCase(proposal.evaluation.action)}</span></div>
                <div className="tiny mt-8">{proposal.evaluation.reason}</div>
                <div className="tiny faint mt-8">Rules: {proposal.evaluation.rules?.join(', ') || '—'} · confidence {proposal.evaluation.confidence} · forecast {proposal.evaluation.slot?.date} {proposal.evaluation.slot?.time ?? ''} {proposal.evaluation.slot?.feelsLikeC !== undefined ? `feels ${fmtTemp(proposal.evaluation.slot.feelsLikeC, settings.unitTemp)}` : ''}</div>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                {proposal.adjustment.status === 'pending' ? (
                  <form action={applyWeatherAction}>
                    <input type="hidden" name="workout_id" value={p.id} />
                    <button className="btn btn-primary btn-sm" type="submit"><IconWeather size={14} /> Approve weather change</button>
                  </form>
                ) : <span className="badge amber">Advisory only{p.locked ? ' — session locked' : ''}</span>}
                <form action={dismissWeatherAction}>
                  <input type="hidden" name="workout_id" value={p.id} />
                  <button className="btn btn-sm btn-ghost" type="submit">Dismiss</button>
                </form>
              </div>
            </div>
          </div>
        ) : null}

        {cues.length > 0 ? (
          <ul className="cue-list">
            {cues.slice(0, 3).map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        ) : null}
        {p.description ? (
          <details className="mt-12">
            <summary className="tiny c-lime" style={{ fontWeight: 700 }}>View workout steps &amp; why this session</summary>
            <div className="steps-box">{p.description}</div>
            <div className="tiny muted mt-8">{p.why}{p.success_criterion ? ` · Success: ${p.success_criterion}` : ''}</div>
            {!p.locked && ['draft', 'published'].includes(p.status) ? (
              <form action={fitWorkoutTimeAction} className="row wrap mt-12" style={{ alignItems: 'flex-end' }}>
                <input type="hidden" name="workout_id" value={p.id} />
                <div className="field" style={{ maxWidth: 170 }}>
                  <label className="label" htmlFor={`fit_${p.id}`}>Fit my time</label>
                  <select className="select" id={`fit_${p.id}`} name="minutes" defaultValue={p.duration_min ?? 60}>
                    {Array.from(new Set([30, 45, 60, 75, 90, 105, 120, p.duration_min ?? 60])).sort((a, b) => a - b).map((m) => (
                      <option key={m} value={m}>{m} minutes</option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-sm" type="submit">Resize session</button>
                <span className="tiny faint">{p.status === 'published' ? 'Re-renders and updates Intervals.icu after this click.' : 'Re-renders this draft locally.'}</span>
              </form>
            ) : null}
          </details>
        ) : null}
      </div>
      <div className="stack-sm" style={{ flex: 'none', alignItems: 'stretch' }}>
        {canPublish ? (
          <form action={publishOneAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className="btn btn-primary btn-sm btn-block" type="submit" disabled={p.status !== 'draft'}><IconCheck size={14} /> Approve &amp; publish</button>
          </form>
        ) : null}
        <div className="row" style={{ gap: 5, justifyContent: 'flex-end' }}>
          <form action={toggleLockWorkoutAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className="btn btn-xs" type="submit" title={p.locked ? 'Unlock this session' : 'Lock this session so regeneration leaves it alone'}>{p.locked ? 'Unlock' : 'Lock'}</button>
          </form>
          {canUnpublish ? (
            <form action={unpublishWorkoutAction}>
              <input type="hidden" name="id" value={p.id} />
              <button className="btn btn-xs btn-danger" type="submit">Unpublish</button>
            </form>
          ) : null}
          {canDelete ? (
            <form action={deletePlannedWorkoutAction}>
              <input type="hidden" name="id" value={p.id} />
              <button className="btn btn-xs btn-ghost" type="submit">Delete draft</button>
            </form>
          ) : null}
        </div>
        {canPublish ? <div className="tiny faint" style={{ textAlign: 'right', maxWidth: 110 }}>Manually approved before any ICU write</div> : null}
      </div>
    </div>
  );
}
