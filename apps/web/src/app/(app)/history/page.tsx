import Link from 'next/link';
import { clearFeedbackAction, saveFeedbackAction, syncNowAction } from '@/actions/coach';
import { IconCheck, IconRefresh, IconWeather } from '@/components/Icons';
import { all, addDays, localDateString } from '@/lib/db';
import { isIntervalsConnected } from '@/lib/intervals-service';
import { fmtDate, fmtDuration, fmtDurationSec, fmtNumber, titleCase } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface PendingRow {
  id: string;
  date: string | null;
  start_time: string | null;
  sport: string | null;
  name: string | null;
  duration_sec: number | null;
  load: number | null;
  raw_json: string;
  weather_json: string | null;
  planned_workout_id: number | null;
  planned_title: string | null;
  planned_date: string | null;
  planned_duration: number | null;
  planned_load: number | null;
  planned_stimulus: string | null;
}

interface FeedbackJoinRow {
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
  activity_name: string | null;
  activity_date: string | null;
  planned_title: string | null;
}

interface CompletedRow {
  id: number;
  date: string;
  title: string;
  sport: string;
  duration_min: number | null;
  expected_load: number | null;
  primary_stimulus: string | null;
  activity_id: string | null;
  activity_name: string | null;
  actual_duration_sec: number | null;
  actual_load: number | null;
  completion: string | null;
  rpe: number | null;
  feel: string | null;
  pain: number | null;
}

function parseWeather(json: string | null): { summary: string } | null {
  if (!json) return null;
  try {
    const w = JSON.parse(json) as Record<string, unknown>;
    const parts: string[] = [];
    const temp = w.average_weather_temp ?? w.average_temp;
    const feels = w.average_feels_like;
    const wind = w.average_wind_speed;
    const gust = w.average_wind_gust;
    const rain = w.max_rain;
    if (typeof temp === 'number') parts.push(`${fmtNumber(temp, 1)}°C`);
    if (typeof feels === 'number') parts.push(`feels ${fmtNumber(feels, 1)}°C`);
    if (typeof wind === 'number') parts.push(`wind ${fmtNumber(wind, 1)}`);
    if (typeof gust === 'number') parts.push(`gust ${fmtNumber(gust, 1)}`);
    if (typeof rain === 'number' && rain > 0) parts.push(`rain ${fmtNumber(rain, 1)} mm`);
    if (typeof w.headwind_percent === 'number' || typeof w.tailwind_percent === 'number') {
      parts.push(`head ${fmtNumber(w.headwind_percent as number | undefined, 0)}% / tail ${fmtNumber(w.tailwind_percent as number | undefined, 0)}%`);
    }
    if (typeof w.description === 'string' && w.description) parts.unshift(w.description);
    return parts.length ? { summary: parts.join(' · ') } : null;
  } catch {
    return null;
  }
}

export default async function HistoryPage() {
  const today = localDateString();
  const connected = isIntervalsConnected();
  const pending = all<PendingRow>(
    `SELECT a.id, a.date, a.start_time, a.sport, a.name, a.duration_sec, a.load, a.raw_json, a.weather_json,
            a.planned_workout_id, p.title AS planned_title, p.date AS planned_date, p.duration_min AS planned_duration,
            p.expected_load AS planned_load, p.primary_stimulus AS planned_stimulus
     FROM activities a
     LEFT JOIN planned_workouts p ON p.id = a.planned_workout_id
     LEFT JOIN post_workout_feedback f ON f.activity_id = a.id
     WHERE a.date >= ? AND f.id IS NULL
     ORDER BY a.date DESC, a.start_time DESC LIMIT 8`,
    addDays(today, -21),
  );
  const feedback = all<FeedbackJoinRow>(
    `SELECT f.*, a.name AS activity_name, a.date AS activity_date, p.title AS planned_title
     FROM post_workout_feedback f
     LEFT JOIN activities a ON a.id = f.activity_id
     LEFT JOIN planned_workouts p ON p.id = f.planned_workout_id
     ORDER BY f.created_at DESC LIMIT 20`,
  );
  const completed = all<CompletedRow>(
    `SELECT p.id, p.date, p.title, p.sport, p.duration_min, p.expected_load, p.primary_stimulus,
            a.id AS activity_id, a.name AS activity_name, a.duration_sec AS actual_duration_sec, a.load AS actual_load,
            f.completion, f.rpe, f.feel, f.pain
     FROM planned_workouts p
     LEFT JOIN activities a ON a.planned_workout_id = p.id
     LEFT JOIN post_workout_feedback f ON f.activity_id = a.id
     WHERE p.status = 'completed'
     ORDER BY p.date DESC LIMIT 25`,
  );

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Review &amp; learn</div>
          <h1 className="page-title">History &amp; feedback</h1>
          <p className="page-sub">Compare what was planned with what happened, then tell the coach how it felt. Feedback is stored locally and shapes the next plan: pain blocks intensity, very hard sessions hold progression, easy ones can advance.</p>
        </div>
        <div className="top-actions">
          <form action={syncNowAction}><button className="btn btn-sm" type="submit"><IconRefresh size={14} /> Sync activities</button></form>
          <Link href="/plan" className="btn btn-sm">Open plan</Link>
        </div>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        {!connected ? (
          <div className="notice warn">Intervals.icu is not connected. <Link href="/settings" style={{ textDecoration: 'underline', fontWeight: 700 }}>Connect in Settings</Link> to sync activities.</div>
        ) : null}

        {/* Pending feedback */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title">Awaiting your feedback <span className="badge amber" style={{ marginLeft: 6 }}>15 seconds each</span></div>
              <div className="card-sub">Recent activities without a survey. It is optional — but feedback is what lets the coach tell “hard because it was productive” from “hard because you were flat”.</div>
            </div>
          </div>
          {pending.length === 0 ? (
            <div className="empty">Nothing to review from the last 3 weeks. Complete a session, sync, and it will show up here.</div>
          ) : (
            <div className="stack">
              {pending.map((a) => {
                const w = parseWeather(a.weather_json);
                const matchLabel = a.planned_title
                  ? `Matched to “${a.planned_title}” (${fmtDuration(a.planned_duration)} / ≈${Math.round(a.planned_load ?? 0)} load)`
                  : 'Unplanned or unmatched session — still counts toward load';
                const loadDelta = a.planned_load !== null && a.load !== null ? Math.round(a.load - a.planned_load) : null;
                return (
                  <div key={a.id} className="card" style={{ background: 'rgba(10,16,23,0.45)' }}>
                    <div className="card-pad">
                      <div className="row between wrap" style={{ alignItems: 'flex-start' }}>
                        <div>
                          <div className="strong" style={{ fontSize: 15 }}>{a.name || a.sport || 'Activity'}</div>
                          <div className="tiny muted">{fmtDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {a.sport} · {fmtDurationSec(a.duration_sec)} · load {a.load !== null ? Math.round(a.load) : '—'}{loadDelta !== null ? ` (${loadDelta >= 0 ? '+' : ''}${loadDelta} vs plan)` : ''}</div>
                          <div className="tiny faint mt-4">{matchLabel}</div>
                          {w ? <div className="tiny c-cyan mt-8"><IconWeather size={12} /> Actual weather: {w.summary}</div> : null}
                        </div>
                        <span className={`badge ${a.planned_title ? 'green' : ''}`}>{a.planned_title ? 'Matched' : 'Unmatched'}</span>
                      </div>
                      <form action={saveFeedbackAction} className="mt-12 stack">
                        <input type="hidden" name="activity_id" value={a.id} />
                        {a.planned_workout_id ? <input type="hidden" name="planned_workout_id" value={a.planned_workout_id} /> : null}
                        <div className="form-grid">
                          <div className="field">
                            <label className="label" htmlFor={`completion_${a.id}`}>Completion</label>
                            <select className="select" id={`completion_${a.id}`} name="completion" defaultValue="full">
                              <option value="full">Completed as planned</option>
                              <option value="partial">Partial / cut short</option>
                              <option value="missed">Missed → did something else</option>
                            </select>
                          </div>
                          <div className="field">
                            <label className="label" htmlFor={`rpe_${a.id}`}>RPE overall (1 easy → 10 max)</label>
                            <select className="select" id={`rpe_${a.id}`} name="rpe" defaultValue="6">
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}{n <= 3 ? ' — easy' : n <= 6 ? ' — steady' : n <= 8 ? ' — hard' : ' — maximal'}</option>)}
                            </select>
                          </div>
                          <div className="field">
                            <label className="label" htmlFor={`feel_${a.id}`}>How did it feel?</label>
                            <select className="select" id={`feel_${a.id}`} name="feel" defaultValue="ok">
                              <option value="good">Good — strong and smooth</option>
                              <option value="ok">OK — normal work</option>
                              <option value="bad">Bad — heavy / struggled</option>
                            </select>
                          </div>
                          <div className="field">
                            <label className="label" htmlFor={`note_${a.id}`}>One-line note (optional)</label>
                            <input className="input" id={`note_${a.id}`} name="note" placeholder="Legs heavy after 3rd rep, heat, work stress…" />
                          </div>
                          <div className="field">
                            <label className="check"><input type="checkbox" name="pain" /> Pain or niggle during/after this session</label>
                          </div>
                          <div className="field">
                            <label className="label" htmlFor={`pain_area_${a.id}`}>Where? (if pain)</label>
                            <input className="input" id={`pain_area_${a.id}`} name="pain_area" placeholder="e.g. left knee, lower back" />
                          </div>
                        </div>
                        <div className="row wrap">
                          <button className="btn btn-primary btn-sm" type="submit"><IconCheck size={14} /> Save feedback</button>
                          <span className="tiny faint">Effects: pain → remove intensity for that sport; partial/very hard → hold progression; good + easy → can advance.</span>
                        </div>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="grid cols-2">
          {/* Feedback saved */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Feedback log</div>
                <div className="card-sub">What you told the coach, and when.</div>
              </div>
              <span className="badge">{feedback.length} entries</span>
            </div>
            {feedback.length === 0 ? <div className="empty">No feedback saved yet.</div> : (
              <div className="stack-sm">
                {feedback.map((f) => (
                  <div key={f.id} style={{ padding: '10px 12px', border: '1px solid var(--border-soft)', borderRadius: 11, background: 'rgba(10,16,23,0.5)' }}>
                    <div className="row between wrap">
                      <div className="strong small">{f.planned_title || f.activity_name || 'Activity'}</div>
                      <form action={clearFeedbackAction}><input type="hidden" name="id" value={f.id} /><button className="btn btn-xs btn-ghost" type="submit">Delete</button></form>
                    </div>
                    <div className="row wrap mt-4" style={{ gap: 6 }}>
                      <span className={`badge ${f.completion === 'full' ? 'green' : f.completion === 'partial' ? 'amber' : 'red'}`}>{titleCase(f.completion)}</span>
                      {f.rpe !== null ? <span className="badge">RPE {f.rpe}</span> : null}
                      {f.feel ? <span className={`badge ${f.feel === 'good' ? 'green' : f.feel === 'bad' ? 'red' : ''}`}>Felt {f.feel}</span> : null}
                      {f.pain ? <span className="badge red">Pain{f.pain_area ? `: ${f.pain_area}` : ''}</span> : null}
                      {f.activity_date ? <span className="tiny faint">{fmtDate(f.activity_date, { day: 'numeric', month: 'short' })}</span> : null}
                    </div>
                    {f.note ? <div className="tiny muted mt-8">“{f.note}”</div> : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Completed planned */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Completed planned sessions</div>
                <div className="card-sub">Planned vs actual duration and load.</div>
              </div>
              <span className="badge green">{completed.length}</span>
            </div>
            {completed.length === 0 ? <div className="empty">No completed planned sessions yet. Once Intervals.icu syncs an activity that matches a published session, it appears here.</div> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Date</th><th>Session</th><th>Plan</th><th>Actual</th><th>Feedback</th></tr></thead>
                  <tbody>
                    {completed.map((c) => (
                      <tr key={c.id}>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(c.date, { day: 'numeric', month: 'short' })}</td>
                        <td><div className="strong">{c.title}</div><div className="tiny muted">{c.activity_name || 'no activity linked'}</div></td>
                        <td className="tiny">{fmtDuration(c.duration_min)}<br />load {c.expected_load ? Math.round(c.expected_load) : '—'}</td>
                        <td className="tiny">{c.actual_duration_sec ? fmtDurationSec(c.actual_duration_sec) : '—'}<br />load {c.actual_load !== null ? Math.round(c.actual_load) : '—'}</td>
                        <td className="tiny">{c.completion ? <><span className="badge green">{titleCase(c.completion)}</span>{c.rpe !== null ? ` RPE ${c.rpe}` : ''}{c.pain ? ' · pain' : ''}</> : <span className="faint">pending</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
