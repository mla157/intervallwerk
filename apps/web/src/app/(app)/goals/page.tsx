import {
  deleteFixedSessionAction,
  deleteGoalAction,
  saveAvailabilityAction,
  saveFixedSessionAction,
  saveGoalAction,
  savePreferencesAction,
} from '@/actions/coach';
import { IconLock, IconPlus } from '@/components/Icons';
import { all, localDateString } from '@/lib/db';
import { getSettings, SPORT_OPTIONS, WEEKDAY_NAMES } from '@/lib/settings';
import { fmtDate, fmtDuration, titleCase } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface GoalRow {
  id: number;
  kind: string;
  title: string;
  sport: string | null;
  date: string | null;
  priority: string | null;
  metric: string | null;
  target: number | null;
  notes: string | null;
}
interface FixedRow {
  id: number;
  title: string;
  sport: string;
  weekday: number | null;
  date: string | null;
  start_time: string | null;
  duration_min: number;
  intensity: string;
  notes: string | null;
}
interface AvailRow {
  weekday: number;
  available: number;
  max_minutes: number;
  preferred_time: string | null;
}

export default async function GoalsPage() {
  const settings = getSettings();
  const goals = all<GoalRow>('SELECT * FROM goals ORDER BY (date IS NULL), date ASC, id DESC');
  const fixed = all<FixedRow>('SELECT * FROM fixed_sessions ORDER BY (weekday IS NULL), weekday ASC, date ASC, id DESC');
  const availRows = all<AvailRow>('SELECT * FROM availability ORDER BY weekday ASC');
  const availByDay = new Map(availRows.map((r) => [r.weekday, r]));
  const today = localDateString();

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Athlete setup</div>
          <h1 className="page-title">Goals &amp; availability</h1>
          <p className="page-sub">Tell the planner what you are training for, when you can train, and what is non-negotiable. Changes apply to the next plan you generate.</p>
        </div>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        <div className="grid cols-2">
          {/* Goals */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Goals</div>
                <div className="card-sub">A/B/C events or performance targets. The nearest A goal drives periodization and taper.</div>
              </div>
              <span className="badge lime">{goals.length} active</span>
            </div>
            <div className="stack-sm" style={{ marginBottom: 14 }}>
              {goals.length === 0 ? <div className="empty">No goals yet. Add an event or performance target below.</div> : null}
              {goals.map((g) => (
                <div key={g.id} className="row between" style={{ padding: '10px 12px', border: '1px solid var(--border-soft)', borderRadius: 11, background: 'rgba(10,16,23,0.5)' }}>
                  <div>
                    <div className="strong">{g.title}</div>
                    <div className="tiny muted">
                      {g.kind === 'event' ? `${g.priority ?? 'A'} event` : titleCase(g.kind)}
                      {g.sport ? ` · ${SPORT_OPTIONS.find((s) => s.value === g.sport)?.label ?? g.sport}` : ''}
                      {g.date ? ` · ${fmtDate(g.date, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                      {g.metric ? ` · ${g.metric}${g.target ? ` ${g.target}` : ''}` : ''}
                    </div>
                  </div>
                  <form action={deleteGoalAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <button className="btn btn-xs btn-danger" type="submit">Remove</button>
                  </form>
                </div>
              ))}
            </div>
            <details className="fold">
              <summary className="btn btn-primary btn-sm"><IconPlus size={14} /> Add goal</summary>
              <form action={saveGoalAction} className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="goal_kind">Goal type</label>
                  <select className="select" id="goal_kind" name="kind" defaultValue="event">
                    <option value="event">Event / race (A/B/C)</option>
                    <option value="performance">Performance target (FTP, 5K, distance…)</option>
                    <option value="consistency">Consistency / health</option>
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_title">Title</label>
                  <input className="input" id="goal_title" name="title" placeholder="e.g. Mallorca 312" required />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_sport">Sport</label>
                  <select className="select" id="goal_sport" name="sport" defaultValue={settings.primarySport}>
                    {SPORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_date">Date (optional for non-events)</label>
                  <input className="input" id="goal_date" name="date" type="date" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_priority">Priority</label>
                  <select className="select" id="goal_priority" name="priority" defaultValue="A">
                    <option value="A">A — main goal / taper</option>
                    <option value="B">B — tune-up race</option>
                    <option value="C">C — participation</option>
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_metric">Metric (for performance goals)</label>
                  <input className="input" id="goal_metric" name="metric" placeholder="FTP / 10K time / distance km" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_target">Target value</label>
                  <input className="input" id="goal_target" name="target" type="number" step="0.1" placeholder="e.g. 270" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_notes">Notes</label>
                  <input className="input" id="goal_notes" name="notes" placeholder="Course, travel, priorities…" />
                </div>
                <div className="full"><button className="btn btn-primary" type="submit">Save goal</button></div>
              </form>
            </details>
          </section>

          {/* Sports & preferences */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Sports &amp; planning preferences</div>
                <div className="card-sub">Cycling is the flagship and default. Enable every sport you want the planner to schedule.</div>
              </div>
            </div>
            <form action={savePreferencesAction} className="form-grid">
              <div className="field">
                <label className="label" htmlFor="primary_sport">Primary sport</label>
                <select className="select" id="primary_sport" name="primary_sport" defaultValue={settings.primarySport}>
                  {SPORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="horizon_weeks">Default detailed horizon (max 16 weeks)</label>
                <input className="input" id="horizon_weeks" name="horizon_weeks" type="number" min={1} max={16} defaultValue={settings.horizonWeeks} />
              </div>
              <div className="field full">
                <label className="label">Enabled sports</label>
                <div className="row wrap" style={{ gap: 12 }}>
                  {SPORT_OPTIONS.filter((s) => s.family !== 'other').map((s) => (
                    <label key={s.value} className="check">
                      <input type="checkbox" name="enabled_sports" value={s.value} defaultChecked={settings.enabledSports.includes(s.value)} />
                      {s.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="label" htmlFor="rest_day">Preferred full rest day</label>
                <select className="select" id="rest_day" name="rest_day" defaultValue={settings.restDay === null ? '' : String(settings.restDay)}>
                  <option value="">Flexible</option>
                  {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="plan_day">Weekly plan draft day</label>
                <select className="select" id="plan_day" name="plan_day" defaultValue={String(settings.planDay)}>
                  {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="max_hard_days">Max hard days / week</label>
                <select className="select" id="max_hard_days" name="max_hard_days" defaultValue={String(settings.maxHardDays)}>
                  <option value="1">1 — very conservative</option>
                  <option value="2">2 — recommended for intermediate</option>
                  <option value="3">3 — ambitious</option>
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="ramp_rate">Target CTL ramp (points / week)</label>
                <input className="input" id="ramp_rate" name="ramp_rate" type="number" min={1} max={7} step={0.5} defaultValue={settings.rampRate} />
              </div>
              <div className="field full">
                <label className="check"><input type="checkbox" name="indoor_access" defaultChecked={settings.indoorAccess} /> I have indoor training access (trainer / treadmill / gym)</label>
              </div>
              <div className="full"><button className="btn btn-primary" type="submit">Save preferences</button></div>
            </form>
          </section>
        </div>

        {/* Availability */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title">Weekly availability</div>
              <div className="card-sub">Maximum realistic training time per day. The planner picks a shorter variant if needed; unavailable days are never scheduled.</div>
            </div>
          </div>
          <form action={saveAvailabilityAction} className="stack">
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Day</th><th>Available</th><th>Max minutes</th><th>Preferred start</th></tr>
                </thead>
                <tbody>
                  {WEEKDAY_NAMES.map((name, d) => {
                    const row = availByDay.get(d);
                    const available = row ? Boolean(row.available) : d !== settings.restDay;
                    const maxMinutes = row?.max_minutes ?? (d >= 5 ? 110 : d === settings.restDay ? 0 : 60);
                    return (
                      <tr key={name}>
                        <td className="strong">{name}</td>
                        <td><label className="check"><input type="checkbox" name={`available_${d}`} defaultChecked={available} /> Available</label></td>
                        <td><input className="input" style={{ maxWidth: 110 }} type="number" min={0} max={600} step={5} name={`max_minutes_${d}`} defaultValue={maxMinutes} /></td>
                        <td><input className="input" style={{ maxWidth: 130 }} type="time" name={`preferred_time_${d}`} defaultValue={row?.preferred_time ?? ''} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div><button className="btn btn-primary" type="submit">Save availability</button></div>
          </form>
        </section>

        {/* Fixed sessions */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title"><IconLock size={15} /> Fixed sessions</div>
              <div className="card-sub">Group rides, commutes, swim squad and other non-negotiables. Locked — the planner schedules around them and counts hard ones toward the weekly hard-day budget.</div>
            </div>
            <span className="badge violet">{fixed.length} locked</span>
          </div>
          {fixed.length === 0 ? <div className="empty" style={{ marginBottom: 14 }}>No fixed sessions yet. Add your Saturday group ride or Tuesday commute so the plan respects real life.</div> : (
            <div className="stack-sm" style={{ marginBottom: 14 }}>
              {fixed.map((f) => (
                <div key={f.id} className="row between" style={{ padding: '10px 12px', border: '1px solid var(--border-soft)', borderRadius: 11, background: 'rgba(10,16,23,0.5)' }}>
                  <div>
                    <div className="strong"><span className="badge violet" style={{ marginRight: 7 }}><IconLock size={11} /> Fixed</span>{f.title}</div>
                    <div className="tiny muted">
                      {SPORT_OPTIONS.find((s) => s.value === f.sport)?.label ?? f.sport}
                      {f.weekday !== null ? ` · every ${WEEKDAY_NAMES[f.weekday]}` : ''}{f.date ? ` · ${fmtDate(f.date)}` : ''}
                      {f.start_time ? ` · ${f.start_time}` : ''} · {fmtDuration(f.duration_min)} · {titleCase(f.intensity)}
                    </div>
                  </div>
                  <form action={deleteFixedSessionAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="btn btn-xs btn-danger" type="submit">Remove</button>
                  </form>
                </div>
              ))}
            </div>
          )}
          <details className="fold">
            <summary className="btn btn-primary btn-sm"><IconPlus size={14} /> Add fixed session</summary>
            <form action={saveFixedSessionAction} className="form-grid">
              <div className="field">
                <label className="label" htmlFor="fixed_title">Title</label>
                <input className="input" id="fixed_title" name="title" placeholder="Saturday group ride" required />
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_sport">Sport</label>
                <select className="select" id="fixed_sport" name="sport" defaultValue="Ride">
                  {SPORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_schedule">Repeats</label>
                <select className="select" id="fixed_schedule" name="schedule" defaultValue="weekly">
                  <option value="weekly">Every week</option>
                  <option value="once">One-off date</option>
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_weekday">Weekday (for weekly)</label>
                <select className="select" id="fixed_weekday" name="weekday" defaultValue="5">
                  {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_date">Date (for one-off)</label>
                <input className="input" id="fixed_date" name="date" type="date" min={today} />
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_start">Start time (optional)</label>
                <input className="input" id="fixed_start" name="start_time" type="time" />
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_duration">Duration (minutes)</label>
                <input className="input" id="fixed_duration" name="duration_min" type="number" min={10} max={600} step={5} defaultValue={90} required />
              </div>
              <div className="field">
                <label className="label" htmlFor="fixed_intensity">Typical intensity</label>
                <select className="select" id="fixed_intensity" name="intensity" defaultValue="hard">
                  <option value="easy">Easy — conversational</option>
                  <option value="moderate">Moderate — steady</option>
                  <option value="hard">Hard — fast group / intervals</option>
                </select>
              </div>
              <div className="field full">
                <label className="label" htmlFor="fixed_notes">Notes</label>
                <input className="input" id="fixed_notes" name="notes" placeholder="Club chaingang, ~45 min threshold efforts" />
              </div>
              <div className="full"><button className="btn btn-primary" type="submit">Save fixed session</button></div>
            </form>
          </details>
        </section>
      </div>
    </>
  );
}
