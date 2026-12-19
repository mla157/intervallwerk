import Link from 'next/link';
import {
  adaptationAction,
  applyWeatherAction,
  clearManualWeatherAction,
  dismissWeatherAction,
  fitWorkoutTimeAction,
  generatePlanAction,
  overrideReadinessAction,
  refreshWeatherAction,
  runDailyCheckAction,
  saveCheckinAction,
  saveManualWeatherAction,
  syncNowAction,
} from '@/actions/coach';
import { IconArrow, IconChat, IconCheck, IconLock, IconPlan, IconRefresh, IconSpark, IconWeather } from '@/components/Icons';
import { all, localDateString } from '@/lib/db';
import { getIntervalsConnection, getLatestMetrics, isIntervalsConnected } from '@/lib/intervals-service';
import { getOrComputeReadiness, getCheckinRow } from '@/lib/readiness-service';
import { getActivePlanWindow, getFixedOccurrences, getPlannedRange } from '@/lib/plan-service';
import { getSettings, WEEKDAY_NAMES } from '@/lib/settings';
import {
  WEATHER_TAG_OPTIONS,
  evaluateWeatherForSession,
  getActiveWeatherProposals,
  getForecastWindow,
  getManualWeatherTags,
  getSelectedLocation,
  getWeatherDisplayForDate,
} from '@/lib/weather-service';
import { addDays, mondayOf, weekdayMon0 } from '@/lib/db';
import { fmtDate, fmtDuration, fmtLongDate, fmtTemp, timeAgo, titleCase } from '@/lib/format';
import type { ActivityRow, PlannedWorkoutRow, WeatherAdjustmentRow } from '@/lib/types';
import type { WeatherEvaluation } from '@intervallwerk/core';

export const dynamic = 'force-dynamic';

function statusClass(status: string): string {
  return status === 'green' ? 'green' : status === 'amber' ? 'amber' : status === 'red' ? 'red' : '';
}

function statusLabel(status: string): string {
  return status === 'green' ? 'Green — ready to train' : status === 'amber' ? 'Amber — ease off' : status === 'red' ? 'Red — recover' : 'Check in needed';
}

export default async function TodayPage() {
  const today = localDateString();
  const settings = getSettings();
  const icu = getIntervalsConnection();
  const connected = isIntervalsConnected();
  const readiness = getOrComputeReadiness(today);
  const checkinRow = getCheckinRow(today);
  const metrics = getLatestMetrics();
  const plannedWindow = getActivePlanWindow();
  const todaysWorkouts = getPlannedRange(today, today);
  const todaysFixed = getFixedOccurrences(today, today);
  const todaysActivities = all<ActivityRow>('SELECT * FROM activities WHERE date = ? ORDER BY start_time', today);
  const proposals = getActiveWeatherProposals(todaysWorkouts.map((w) => w.id));
  const manualTags = getManualWeatherTags(today);
  const weatherToday = getWeatherDisplayForDate(today, settings);
  const location = getSelectedLocation(settings);
  const forecast = getForecastWindow();
  const hasForecast = Boolean(forecast.start && forecast.end && today >= forecast.start && today <= forecast.end);

  const fixedAdvisories: Array<{ title: string; evaluation: WeatherEvaluation }> = [];
  for (const f of todaysFixed) {
    const ev = evaluateWeatherForSession({ date: today, startTime: f.startTime, sport: f.sport, isFixed: true, locked: true, durationMin: f.durationMin }, settings);
    if (ev && ev.level > 0) fixedAdvisories.push({ title: f.title, evaluation: ev });
  }

  const r = readiness.row;
  const p = readiness.parsed;
  const ringPct = r.score ?? 0;
  const remainingDays = plannedWindow ? Math.max(0, Math.round((new Date(addDays(plannedWindow.start_date, plannedWindow.weeks * 7 - 1)).getTime() - new Date(today).getTime()) / 86_400_000)) : null;

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">{fmtLongDate(today)}</div>
          <h1 className="page-title">{icu?.athlete_name ? `Morning, ${icu.athlete_name.split(' ')[0]}.` : 'Today'}</h1>
          <p className="page-sub">Readiness, weather and today&apos;s plan in one place. Recommendations are proposals — nothing reaches Intervals.icu until you approve it.</p>
        </div>
        <div className="top-actions">
          <form action={runDailyCheckAction}><button className="btn btn-primary btn-sm" type="submit"><IconSpark size={14} /> Run daily check</button></form>
          <form action={syncNowAction}><button className="btn btn-sm" type="submit"><IconRefresh size={14} /> Sync now</button></form>
        </div>
      </div>

      {!connected ? (
        <div className="notice warn" style={{ marginBottom: 16 }}>
          Intervals.icu is not connected yet. <Link href="/settings" style={{ textDecoration: 'underline', fontWeight: 700 }}>Connect your API key in Settings</Link> to sync wellness, activities, zones and weather.
        </div>
      ) : null}
      {connected && !plannedWindow ? (
        <div className="plan-banner" style={{ marginBottom: 16 }}>
          <div>
            <div className="strong" style={{ fontSize: 16 }}>No training plan yet</div>
            <div className="small muted mt-4">Generate a draft plan for the next weeks — up to 16. Or finish the guided setup first.</div>
          </div>
          <div className="row wrap">
            <Link href="/onboarding" className="btn btn-sm">Setup guide</Link>
            <form action={generatePlanAction}>
              <input type="hidden" name="weeks" value={settings.horizonWeeks} />
              <button className="btn btn-primary btn-sm" type="submit"><IconSpark size={14} /> Generate {settings.horizonWeeks}-week draft</button>
            </form>
          </div>
        </div>
      ) : null}

      <div className="grid hero-grid" style={{ gap: 16 }}>
        {/* Readiness hero */}
        <section className="hero-card">
          <div className="hero-top">
            <div>
              <div className="eyebrow">Readiness</div>
              <div className="greeting">{statusLabel(r.status)}</div>
            </div>
            <span className={`badge ${r.confidence === 'high' ? 'green' : r.confidence === 'medium' ? 'cyan' : r.confidence === 'low' ? 'amber' : ''}`}>Confidence: {r.confidence}</span>
          </div>
          <div className="readiness-wrap mt-16">
            <div className={`ring ${statusClass(r.status)}`} style={{ ['--pct' as string]: ringPct }}>
              <div className="ring-inner">
                <div className="ring-score">{r.score !== null ? Math.round(r.score) : '—'}</div>
                <div className="ring-label">{titleCase(r.status)}</div>
              </div>
            </div>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <p className="small">{r.summary || 'Log a quick check-in so the coach can assess your day.'}</p>
              <div className="driver-list">
                {p.drivers.slice(0, 5).map((d) => (
                  <div key={d.key} className="driver">
                    <span className={`driver-mark ${d.direction === 'positive' ? 'pos' : d.direction === 'negative' ? 'neg' : 'neu'}`}>{d.direction === 'positive' ? '+' : d.direction === 'negative' ? '−' : '•'}</span>
                    <span><strong>{d.label}:</strong> {d.detail}</span>
                  </div>
                ))}
                {p.drivers.length === 0 ? <div className="driver"><span className="driver-mark neu">•</span><span>No wearable baseline yet — a quick check-in is enough to get a recommendation.</span></div> : null}
              </div>
              <div className="row wrap mt-12">
                <span className={`badge ${r.action_ceiling === 'proceed' ? 'green' : r.action_ceiling === 'cap' ? 'amber' : 'red'}`}>
                  {r.action_ceiling === 'proceed' ? 'Ceiling: proceed as planned' : r.action_ceiling === 'cap' ? 'Ceiling: cap intensity, never increase load' : 'Ceiling: rest or easy only'}
                </span>
                {p.flags.filter((f) => !f.startsWith('override')).slice(0, 3).map((f) => <span key={f} className="badge red">{titleCase(f.replaceAll('_', ' '))}</span>)}
              </div>
            </div>
          </div>

          <div className="row wrap mt-16" style={{ gap: 8 }}>
            <span className="badge cyan">CTL {metrics.ctl !== null ? metrics.ctl.toFixed(1) : '—'}</span>
            <span className="badge violet">ATL {metrics.atl !== null ? metrics.atl.toFixed(1) : '—'}</span>
            <span className="badge">TSB {metrics.ctl !== null && metrics.atl !== null ? (metrics.ctl - metrics.atl).toFixed(1) : '—'}</span>
            <span className="badge">HRV {metrics.hrv !== null ? Math.round(metrics.hrv) : '—'}</span>
            <span className="badge">RHR {metrics.restingHR !== null ? `${metrics.restingHR} bpm` : '—'}</span>
            <span className="badge">Sleep {metrics.sleepSecs ? fmtDuration(Math.round(metrics.sleepSecs / 60)) : '—'}</span>
            {icu?.last_sync_at ? <span className="tiny faint">synced {timeAgo(icu.last_sync_at)}</span> : null}
             {r.override ? <span className="badge violet">Manual override: {r.override}</span> : null}
          </div>
          <div className="row wrap mt-8" style={{ gap: 10 }}>
            <details>
              <summary className="tiny muted" style={{ cursor: 'pointer' }}>How you feel overrides the wearable? Set manual readiness</summary>
              <div className="row wrap mt-8">
                {(['green', 'amber', 'red'] as const).map((s) => (
                  <form action={overrideReadinessAction} key={s}>
                    <input type="hidden" name="date" value={today} />
                    <input type="hidden" name="override" value={s} />
                    <button className={`btn btn-xs ${r.override === s ? 'btn-primary' : ''}`} type="submit" title={`Override readiness to ${s}`}>{titleCase(s)}</button>
                  </form>
                ))}
                {r.override ? (
                  <form action={overrideReadinessAction}>
                    <input type="hidden" name="date" value={today} />
                    <input type="hidden" name="override" value="" />
                    <button className="btn btn-xs btn-ghost" type="submit">Clear override</button>
                  </form>
                ) : null}
                <span className="tiny faint">Overrides are logged; the underlying score stays visible.</span>
              </div>
            </details>
          </div>
          <details className={`fold mt-16`} open={r.status === 'checkin' || Boolean(checkinRow)}>
            <summary className="btn btn-sm">Quick check-in {checkinRow ? <span className="badge green" style={{ marginLeft: 4 }}><IconCheck size={11} /> saved</span> : <span className="badge amber" style={{ marginLeft: 4 }}>15 sec</span>}</summary>
            <form action={saveCheckinAction} className="stack">
              <input type="hidden" name="date" value={today} />
              <div className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="sleep_quality">Sleep quality (1 poor → 5 great)</label>
                  <select className="select" id="sleep_quality" name="sleep_quality" defaultValue={checkinRow?.sleep_quality ?? 4}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="energy">Energy (1 empty → 5 fresh)</label>
                  <select className="select" id="energy" name="energy" defaultValue={checkinRow?.energy ?? 4}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="soreness">Muscle soreness (1 none → 5 severe)</label>
                  <select className="select" id="soreness" name="soreness" defaultValue={checkinRow?.soreness ?? 1}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="stress">Life stress (1 low → 5 high)</label>
                  <select className="select" id="stress" name="stress" defaultValue={checkinRow?.stress ?? 2}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="field full">
                  <div className="row wrap" style={{ gap: 18 }}>
                    <label className="check"><input type="checkbox" name="illness" defaultChecked={Boolean(checkinRow?.illness)} /> I feel ill / feverish</label>
                    <label className="check"><input type="checkbox" name="pain" defaultChecked={Boolean(checkinRow?.pain)} /> Pain or niggle</label>
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="pain_area">Pain area (optional)</label>
                  <input className="input" id="pain_area" name="pain_area" defaultValue={checkinRow?.pain_area ?? ''} placeholder="e.g. left knee" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="checkin_comments">Note (optional)</label>
                  <input className="input" id="checkin_comments" name="comments" defaultValue={checkinRow?.comments ?? ''} placeholder="Slept badly, long day at work…" />
                </div>
              </div>
              <div className="row wrap">
                <button className="btn btn-primary btn-sm" type="submit">Save check-in &amp; recompute readiness</button>
                <span className="tiny faint">Your own feeling matters — a wearable score never overrides how you actually feel.</span>
              </div>
            </form>
          </details>
        </section>

        {/* Weather today */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title"><IconWeather size={16} /> Weather today</div>
              <div className="card-sub">{location ? `${location.label ?? location.location ?? 'Forecast location'}${hasForecast ? '' : ' · today is outside the cached forecast window'}` : 'No forecast location configured'}</div>
            </div>
            <form action={refreshWeatherAction}><button className="btn btn-xs" type="submit" title="Fetch forecast & refresh weather proposals"><IconRefresh size={12} /> Refresh</button></form>
          </div>
          {weatherToday && hasForecast ? (
            <div className="weather-strip">
              <div className="weather-dot"><IconWeather size={20} /></div>
              <div>
                <div className="weather-temp">{fmtTemp(weatherToday.feelsLikeC ?? weatherToday.tempC, settings.unitTemp)}</div>
                <div className="small muted">feels like{weatherToday.feelsLikeC !== undefined ? ` · air ${fmtTemp(weatherToday.tempC, settings.unitTemp)}` : ''}{weatherToday.condition ? ` · ${weatherToday.condition}` : ''}</div>
              </div>
              <div className="stack-sm" style={{ marginLeft: 'auto', minWidth: 130 }}>
                <div className="row between small"><span className="muted">Wind</span><span>{Math.round(weatherToday.windKmh ?? 0)} km/h</span></div>
                <div className="row between small"><span className="muted">Gusts</span><span>{Math.round(weatherToday.gustKmh ?? 0)} km/h</span></div>
                <div className="row between small"><span className="muted">Rain</span><span>{weatherToday.rainMm ? `${weatherToday.rainMm.toFixed(1)} mm` : 'none'}</span></div>
              </div>
            </div>
          ) : (
            <div className="notice info">
              {location ? 'Today is outside the forecast window or the forecast has no slots for today. ' : 'Add a forecast location in Intervals.icu and sync, or use manual tags below. '}
              Automatic weather adjustments only apply on days with forecast data; manual tags always work.
            </div>
          )}

          <div className="divider" />
          <details className="fold weather-manual" open={manualTags.length > 0}>
            <summary>
              <span className="small strong">
                Manual weather override for today
                {manualTags.length ? <span className="badge amber" style={{ marginLeft: 6 }}>{manualTags.length} active</span> : null}
              </span>
              <span className="tiny muted">Training somewhere else or the forecast is missing? Tags feed the same deterministic rules.</span>
            </summary>
            <form action={saveManualWeatherAction} className="stack-sm">
              <input type="hidden" name="date" value={today} />
              <div className="row wrap" style={{ gap: 7 }}>
                {WEATHER_TAG_OPTIONS.map((t) => (
                  <label key={t.value} className="check chip-check">
                    <input type="checkbox" name="weather_tags" value={t.value} defaultChecked={manualTags.includes(t.value)} /> {t.label}
                  </label>
                ))}
              </div>
              <div className="row wrap">
                <button className="btn btn-sm" type="submit">Apply manual tags</button>
              </div>
            </form>
            {manualTags.length ? (
              <form action={clearManualWeatherAction} className="mt-8">
                <input type="hidden" name="date" value={today} />
                <button className="btn btn-xs btn-ghost" type="submit">Clear manual tags</button>
              </form>
            ) : null}
          </details>

          {fixedAdvisories.map((a) => (
            <div key={a.title} className="notice warn mt-12">
              <strong><IconLock size={12} /> Fixed session “{a.title}” — advisory only:</strong> {a.evaluation.headline}. {a.evaluation.reason} Fixed sessions are never moved automatically.
            </div>
          ))}
        </section>
      </div>

      {/* Today's sessions */}
      <div className="grid" style={{ gap: 16, marginTop: 16 }}>
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title">Today&apos;s plan</div>
              <div className="card-sub">
                {todaysWorkouts.length + todaysFixed.length === 0
                  ? 'Nothing scheduled today.'
                  : `${todaysWorkouts.length} planned session${todaysWorkouts.length === 1 ? '' : 's'}${todaysFixed.length ? ` · ${todaysFixed.length} fixed block${todaysFixed.length === 1 ? '' : 's'}` : ''}.`}
              </div>
            </div>
            <div className="row wrap">
              <Link href="/plan" className="btn btn-sm">Open full plan <IconArrow size={14} /></Link>
            </div>
          </div>

          {todaysFixed.map((f) => (
            <div key={`fixed-${f.id}`} className="workout-card fixed" style={{ marginBottom: 10 }}>
              <div>
                <div className="row wrap" style={{ gap: 7 }}>
                  <span className="badge violet"><IconLock size={11} /> Fixed · locked</span>
                  <span className="badge">{f.sport}</span>
                  {f.startTime ? <span className="muted small">{f.startTime}</span> : null}
                </div>
                <div className="workout-title" style={{ marginTop: 7 }}>{f.title}</div>
                <div className="workout-meta"><span>{fmtDuration(f.durationMin)}</span><span>{titleCase(f.intensity)}</span>{f.notes ? <span>{f.notes}</span> : null}</div>
                <div className="tiny muted mt-8">Locked by you — the planner, weather rules and chat never move or edit this session.</div>
              </div>
            </div>
          ))}

          {todaysWorkouts.length === 0 && todaysFixed.length === 0 ? (
            <div className="empty">
              <div className="strong" style={{ color: 'var(--text)', marginBottom: 5 }}>Rest day — or an unplanned session?</div>
              {todaysActivities.length ? <span>You logged {todaysActivities.map((a) => a.name).join(', ')} today — nice. It will count toward load.</span> : <span>Nothing scheduled. Check the plan for upcoming days, or use the time for recovery.</span>}
            </div>
          ) : null}

          <div className="stack">
            {todaysWorkouts.map((w) => (
              <TodayWorkoutCard key={w.id} w={w} proposal={proposals.find((pr) => pr.workout.id === w.id) ?? null} readinessStatus={r.status} settings={settings} />
            ))}
          </div>

          {todaysActivities.length > 0 ? (
            <div className="mt-16">
              <div className="small strong" style={{ marginBottom: 8 }}>Activities synced today</div>
              <div className="row wrap">
                {todaysActivities.map((a) => (
                  <div key={a.id} className="badge green" style={{ padding: '7px 10px' }}>
                    <IconCheck size={12} /> {a.name || a.sport} · {fmtDuration(Math.round((a.duration_sec ?? 0) / 60))}{a.load ? ` · load ${Math.round(a.load)}` : ''}
                    {a.planned_workout_id ? ' · matched' : ' · unplanned'}
                  </div>
                ))}
              </div>
              <div className="tiny muted mt-8">After training, add a 15-second feedback survey in <Link href="/history" className="c-lime" style={{ textDecoration: 'underline' }}>History</Link> so the next plan learns whether it felt right.</div>
            </div>
          ) : null}
        </section>

        <div className="grid cols-3">
          <div className="card card-pad quick-card">
            <div className="quick-card-top">
              <span className="stat-label">Active plan</span>
              <span className="quick-icon"><IconPlan size={16} /></span>
            </div>
            <div className="stat-value">{plannedWindow ? `${plannedWindow.weeks} weeks` : 'None yet'}</div>
            <div className="stat-note">{plannedWindow ? `From ${fmtDate(plannedWindow.start_date, { day: 'numeric', month: 'short' })}${remainingDays !== null ? ` · ${remainingDays} days of window left` : ''}` : 'Generate a draft plan on the Plan page or Setup guide.'}</div>
            <Link href="/plan" className="quick-link">Go to plan <IconArrow size={14} /></Link>
          </div>
          <div className="card card-pad quick-card">
            <div className="quick-card-top">
              <span className="stat-label">Weather adjustments</span>
              <span className="quick-icon"><IconWeather size={16} /></span>
            </div>
            <div className="stat-value">{settings.weatherEnabled ? (hasForecast ? 'Forecast live' : 'Manual / waiting') : 'Disabled'}</div>
            <div className="stat-note">{settings.weatherEnabled ? `${proposals.length} active adjustment${proposals.length === 1 ? '' : 's'} today · sensitivity ${settings.weatherSensitivity}` : 'Enable in Settings.'}</div>
            <Link href="/settings#weather" className="quick-link">Weather settings <IconArrow size={14} /></Link>
          </div>
          <div className="card card-pad quick-card">
            <div className="quick-card-top">
              <span className="stat-label">Ask your coach</span>
              <span className="quick-icon"><IconChat size={16} /></span>
            </div>
            <div className="stat-value">Explain or adjust</div>
            <div className="stat-note">Chat can answer using your plan, readiness and weather — plan edits still need your approval and manual publish.</div>
            <Link href="/coach" className="quick-link">Open coach chat <IconArrow size={14} /></Link>
          </div>
        </div>
      </div>
    </>
  );
}

function TodayWorkoutCard({
  w,
  proposal,
  readinessStatus,
  settings,
}: {
  w: PlannedWorkoutRow;
  proposal: ReturnType<typeof getActiveWeatherProposals>[number] | null;
  readinessStatus: string;
  settings: ReturnType<typeof getSettings>;
}) {
  let cues: string[] = [];
  try { cues = JSON.parse(w.cues_json ?? '[]'); } catch { /* ignore */ }
  const cls = w.status === 'completed' ? 'done' : w.key_session ? 'key' : '';
  const canAdapt = !w.locked && ['draft', 'published'].includes(w.status);
  return (
    <div className={`workout-card ${cls}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row wrap" style={{ gap: 7 }}>
          {w.start_time ? <span className="muted small strong">{w.start_time}</span> : null}
          <span className={`badge ${w.status === 'draft' ? 'amber' : w.status === 'published' ? 'green' : w.status === 'completed' ? 'green' : 'red'}`}>
            {w.status === 'draft' ? 'Draft — publish in Plan' : w.status === 'published' ? 'Published on Intervals.icu' : w.status === 'completed' ? 'Completed' : titleCase(w.status)}
          </span>
          <span className="badge">{w.sport}</span>
          {w.indoor ? <span className="badge cyan">Indoor</span> : null}
          {w.locked ? <span className="badge violet"><IconLock size={11} /> Locked</span> : null}
          {w.weather_adjusted ? <span className="badge amber">Weather-adjusted</span> : null}
          {w.key_session ? <span className="badge lime">Key session</span> : null}
        </div>
        <div className="workout-title" style={{ marginTop: 8 }}>{w.title}</div>
        <div className="workout-meta">
          <span>{fmtDuration(w.duration_min)}</span>
          {w.expected_load ? <span>≈ {Math.round(w.expected_load)} load</span> : null}
          {w.primary_stimulus ? <span>{titleCase(w.primary_stimulus)}</span> : null}
          {w.phase ? <span>{titleCase(w.phase)} phase</span> : null}
        </div>
        {w.purpose ? <div className="workout-purpose">{w.purpose}</div> : null}
        {cues.length ? (
          <ul className="cue-list">
            {cues.slice(0, 3).map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        ) : null}
        {w.success_criterion ? <div className="tiny muted mt-8"><strong>Success:</strong> {w.success_criterion}</div> : null}
        {w.weather_note ? <div className="notice warn mt-12"><strong>Weather note:</strong> {w.weather_note}</div> : null}

        {w.description ? (
          <details className="mt-12">
            <summary className="tiny c-lime" style={{ fontWeight: 700 }}>View workout steps, why this session &amp; Fit my time</summary>
            <div className="steps-box">{w.description}</div>
            <div className="tiny muted mt-8">{w.why}</div>
            {canAdapt ? (
              <form action={fitWorkoutTimeAction} className="row wrap mt-12" style={{ alignItems: 'flex-end' }}>
                <input type="hidden" name="workout_id" value={w.id} />
                <div className="field" style={{ maxWidth: 170 }}>
                  <label className="label" htmlFor={`fit_${w.id}`}>Fit my time</label>
                  <select className="select" id={`fit_${w.id}`} name="minutes" defaultValue={w.duration_min ?? 60}>
                    {Array.from(new Set([30, 45, 60, 75, 90, 105, 120, w.duration_min ?? 60])).sort((a, b) => a - b).map((m) => (
                      <option key={m} value={m}>{m} minutes</option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-sm" type="submit">Resize session (needs approval click)</button>
                <span className="tiny faint">Re-renders the same stimulus for the time you actually have. {w.status === 'published' ? 'Updates Intervals.icu after you click.' : 'Updates this draft locally.'}</span>
              </form>
            ) : null}
          </details>
        ) : null}

        {proposal?.evaluation ? (
          <div className="notice warn mt-12">
            <div className="row between wrap" style={{ alignItems: 'flex-start', gap: 10 }}>
              <div style={{ flex: '1 1 260px' }}>
                <div className="strong"><IconWeather size={14} /> {proposal.evaluation.headline} <span className="badge amber" style={{ marginLeft: 6 }}>{titleCase(proposal.evaluation.action)}</span></div>
                <div className="tiny mt-8">{proposal.evaluation.reason}</div>
                <div className="tiny faint mt-8">Forecast {proposal.evaluation.slot?.time ?? ''} {proposal.evaluation.slot?.feelsLikeC !== undefined ? `· feels ${fmtTemp(proposal.evaluation.slot.feelsLikeC, settings.unitTemp)}` : ''}{proposal.evaluation.alternativeSlot?.time ? ` · cooler/drier slot ${proposal.evaluation.alternativeSlot.time}` : ''} · confidence {proposal.evaluation.confidence}</div>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                {proposal.adjustment.status === 'pending' ? (
                  <form action={applyWeatherAction}>
                    <input type="hidden" name="workout_id" value={w.id} />
                    <button className="btn btn-primary btn-sm" type="submit"><IconWeather size={14} /> Approve weather change</button>
                  </form>
                ) : <span className="badge amber">Advisory only{w.locked ? ' — locked' : ''}</span>}
                <form action={dismissWeatherAction}>
                  <input type="hidden" name="workout_id" value={w.id} />
                  <button className="btn btn-sm btn-ghost" type="submit">Dismiss</button>
                </form>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {canAdapt && (readinessStatus === 'amber' || readinessStatus === 'red') ? (
        <div className="stack-sm" style={{ flex: 'none', minWidth: 132 }}>
          <div className="tiny strong" style={{ color: readinessStatus === 'red' ? 'var(--red)' : 'var(--amber)', textAlign: 'right' }}>Readiness says {readinessStatus === 'red' ? 'rest/easy' : 'ease off'}</div>
          <form action={adaptationAction}>
            <input type="hidden" name="workout_id" value={w.id} />
            <input type="hidden" name="adapt_action" value="ease" />
            <button className="btn btn-sm btn-block" type="submit">Approve: ease session</button>
          </form>
          <form action={adaptationAction}>
            <input type="hidden" name="workout_id" value={w.id} />
            <input type="hidden" name="adapt_action" value="rest" />
            <button className="btn btn-sm btn-danger btn-block" type="submit">Approve: rest today</button>
          </form>
          <div className="tiny faint" style={{ textAlign: 'right' }}>Only applied when you click.</div>
        </div>
      ) : null}
    </div>
  );
}
