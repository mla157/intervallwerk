import Link from 'next/link';
import {
  deleteFixedSessionAction,
  deleteGoalAction,
  deleteIcuGoalAction,
  saveAvailabilityAction,
  saveFixedSessionAction,
  saveGoalAction,
  savePreferencesAction,
  syncNowAction,
} from '@/actions/coach';
import { IconCheck, IconLock, IconPlus, IconRefresh, IconTarget } from '@/components/Icons';
import { all, addDays, daysBetween, getState, localDateString } from '@/lib/db';
import { getIcuGoals, isIntervalsConnected, type IcuGoal } from '@/lib/intervals-service';
import { getSettings, SPORT_OPTIONS, WEEKDAY_NAMES } from '@/lib/settings';
import { fmtDate, fmtDuration, titleCase } from '@/lib/format';
import type { FixedSessionRow, GoalRow } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface AvailRow {
  weekday: number;
  available: number;
  max_minutes: number;
  preferred_time: string | null;
}

function priorityBadge(priority: 'A' | 'B' | 'C'): string {
  return priority === 'A' ? 'lime' : priority === 'B' ? 'cyan' : '';
}

function sportLabel(type: string): string {
  return SPORT_OPTIONS.find((s) => s.value === type)?.label ?? type;
}

function countdown(date: string, today: string): string {
  const d = daysBetween(today, date);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d > 1) return `in ${d} days`;
  return `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} ago`;
}

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ editIcu?: string }> }) {
  const params = await searchParams;
  const today = localDateString();
  const settings = getSettings();
  const connected = isIntervalsConnected();
  const goalError = getState('goal_error');

  // Event/race goals are read from the Intervals.icu calendar cache (RACE_A/B/C).
  const icuGoals: IcuGoal[] = getIcuGoals({ upcomingOnly: true });
  // Performance / consistency goals are coach-only and stay local. Legacy local event goals (if any) are shown too.
  const localGoals = all<GoalRow>("SELECT * FROM goals ORDER BY (date IS NULL), date ASC, id DESC");
  const editId = params.editIcu ? Number(params.editIcu) : NaN;
  const editing = Number.isFinite(editId) ? icuGoals.find((g) => g.eventId === editId && g.ownedByApp) ?? null : null;

  const fixed = all<FixedSessionRow>('SELECT * FROM fixed_sessions ORDER BY (weekday IS NULL), weekday ASC, date ASC, id DESC');
  const availRows = all<AvailRow>('SELECT * FROM availability ORDER BY weekday ASC');
  const availByDay = new Map(availRows.map((r) => [r.weekday, r]));
  const nextRace = icuGoals.find((g) => g.priority === 'A') ?? icuGoals[0] ?? null;

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Athlete setup</div>
          <h1 className="page-title">Goals &amp; availability</h1>
          <p className="page-sub">
            Race and event goals are read from your <strong>Intervals.icu calendar</strong> — and event goals you add here are written back to it as <span className="mono">RACE_A / RACE_B / RACE_C</span> events. Performance and consistency goals stay local to the coach.
          </p>
        </div>
        <div className="top-actions">
          {connected ? (
            <form action={syncNowAction}><button className="btn btn-sm" type="submit"><IconRefresh size={14} /> Refresh from Intervals.icu</button></form>
          ) : (
            <Link href="/settings" className="btn btn-sm btn-primary">Connect Intervals.icu</Link>
          )}
        </div>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        {goalError ? <div className="notice err"><strong>Goal not saved:</strong> {goalError}</div> : null}
        {!connected ? (
          <div className="notice warn">
            Intervals.icu is not connected yet. Event/race goals cannot be read from or added to your calendar until you <Link href="/settings" style={{ textDecoration: 'underline', fontWeight: 700 }}>connect in Settings</Link>. Local performance and consistency goals still work.
          </div>
        ) : null}

        {/* Event goals from Intervals.icu */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title"><IconTarget size={16} /> Event &amp; race goals <span className="badge cyan" style={{ marginLeft: 6 }}>Intervals.icu calendar</span></div>
              <div className="card-sub">
                Read from Intervals.icu events with category RACE_A, RACE_B or RACE_C. The nearest A goal drives periodization and taper; B/C races are tune-ups.
                {nextRace ? <> Next: <strong style={{ color: 'var(--text)' }}>{nextRace.title}</strong> ({countdown(nextRace.date, today)}).</> : null}
              </div>
            </div>
            <span className="badge lime">{icuGoals.length} upcoming</span>
          </div>

          {icuGoals.length === 0 ? (
            <div className="empty" style={{ marginBottom: 12 }}>
              No RACE_A / RACE_B / RACE_C events found in your Intervals.icu calendar for the next 12 months.
              {connected ? ' Add one below — it is written straight to Intervals.icu.' : ' Connect Intervals.icu and refresh to read your races.'}
            </div>
          ) : (
            <div className="stack-sm" style={{ marginBottom: 12 }}>
              {icuGoals.map((g) => {
                const days = daysBetween(today, g.date);
                const soon = days >= 0 && days <= 14;
                return (
                  <div key={g.eventId} className="row between wrap" style={{ padding: '12px 13px', border: '1px solid var(--border-soft)', borderRadius: 12, background: 'rgba(10,16,23,0.5)', alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: '1 1 320px' }}>
                      <div className="row wrap" style={{ gap: 7 }}>
                        <span className={`badge ${priorityBadge(g.priority)}`}>{g.priority} {g.priority === 'A' ? 'goal' : 'race'}</span>
                        <span className="strong" style={{ fontSize: 15 }}>{g.title}</span>
                        {soon ? <span className="badge amber">{countdown(g.date, today)}</span> : null}
                        {g.ownedByApp ? <span className="badge violet">Added by app</span> : <span className="badge green"><IconCheck size={11} /> From Intervals.icu</span>}
                      </div>
                      <div className="tiny muted mt-8">
                        {fmtDate(g.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {countdown(g.date, today)} · {sportLabel(g.sport)} · event #{g.eventId}
                      </div>
                      {g.notes ? <div className="small muted mt-8" style={{ whiteSpace: 'pre-wrap' }}>{g.notes}</div> : null}
                      {!g.ownedByApp ? <div className="tiny faint mt-8">Created in Intervals.icu — edit it there; it will refresh here on the next sync.</div> : null}
                    </div>
                    <div className="row wrap" style={{ gap: 6, flex: 'none' }}>
                      {g.ownedByApp ? (
                        <>
                          <Link href={`/goals?editIcu=${g.eventId}`} className="btn btn-xs">Edit</Link>
                          <form action={deleteIcuGoalAction}>
                            <input type="hidden" name="event_id" value={g.eventId} />
                            <button className="btn btn-xs btn-danger" type="submit" title="Deletes this app-owned race event from Intervals.icu">Remove</button>
                          </form>
                        </>
                      ) : (
                        <a href="https://intervals.icu/calendar" target="_blank" rel="noreferrer" className="btn btn-xs btn-ghost">Open Intervals.icu calendar ↗</a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="tiny faint">
            Two-way sync: Intervals.icu → this page via <span className="mono">GET /athlete/0/events</span> (races created in the Intervals.icu app or other tools appear here automatically after sync). This page → Intervals.icu via <span className="mono">POST /athlete/0/events/bulk</span> when you save an event goal. Only goals added here can be edited or removed from this page; externally created races stay read-only.
          </p>
        </section>

        <div className="grid cols-2">
          {/* Add / edit goal */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">{editing ? `Edit event goal #${editing.eventId}` : 'Add a goal'}</div>
                <div className="card-sub">
                  {editing ? 'Saving updates this app-owned RACE event in your Intervals.icu calendar.' : 'Event/race goals are written to your Intervals.icu calendar. Performance and consistency goals stay local to the coach.'}
                </div>
              </div>
              {editing ? <Link href="/goals" className="btn btn-xs btn-ghost">Cancel edit</Link> : <span className="badge"><IconPlus size={12} /> New</span>}
            </div>

            {editing ? (
              <form action={saveGoalAction} className="form-grid">
                <input type="hidden" name="kind" value="event" />
                <input type="hidden" name="icu_event_id" value={editing.eventId} />
                <div className="field full">
                  <label className="label" htmlFor="goal_title">Race / event title</label>
                  <input className="input" id="goal_title" name="title" defaultValue={editing.title} required />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_date">Date</label>
                  <input className="input" id="goal_date" name="date" type="date" defaultValue={editing.date} required />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_priority">Priority</label>
                  <select className="select" id="goal_priority" name="priority" defaultValue={editing.priority}>
                    <option value="A">A — main goal, drives periodization &amp; taper</option>
                    <option value="B">B — tune-up race</option>
                    <option value="C">C — participation / training race</option>
                  </select>
                </div>
                <div className="field full">
                  <label className="label" htmlFor="goal_sport">Sport</label>
                  <select className="select" id="goal_sport" name="sport" defaultValue={editing.sport}>
                    {SPORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    {!SPORT_OPTIONS.some((s) => s.value === editing.sport) ? <option value={editing.sport}>{editing.sport}</option> : null}
                  </select>
                </div>
                <div className="field full">
                  <label className="label" htmlFor="goal_notes">Notes</label>
                  <textarea className="textarea" id="goal_notes" name="notes" defaultValue={editing.notes ?? ''} placeholder="Course, travel, priorities, pacing notes…" />
                </div>
                <div className="full row wrap">
                  <button className="btn btn-primary" type="submit"><IconCheck size={15} /> Save changes to Intervals.icu</button>
                  <Link href="/goals" className="btn btn-ghost">Cancel</Link>
                </div>
              </form>
            ) : (
              <form action={saveGoalAction} className="form-grid">
                <div className="field full">
                  <label className="label" htmlFor="goal_kind">Goal type</label>
                  <select className="select" id="goal_kind" name="kind" defaultValue="event">
                    <option value="event">Event / race — saved to Intervals.icu calendar (RACE_A/B/C)</option>
                    <option value="performance">Performance target — coach-only local (FTP, 5K time, distance…)</option>
                    <option value="consistency">Consistency / health — coach-only local</option>
                  </select>
                  <span className="tiny muted mt-8">Event goals need a date and priority. Performance/consistency goals do not need a priority and never write to Intervals.icu.</span>
                </div>
                <div className="field full">
                  <label className="label" htmlFor="goal_title">Title</label>
                  <input className="input" id="goal_title" name="title" placeholder="e.g. Mallorca 312 or Raise FTP to 280 W" required />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_date">Date <span className="faint">(required for events)</span></label>
                  <input className="input" id="goal_date" name="date" type="date" defaultValue={addDays(today, 84)} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_priority">Priority <span className="faint">(events only)</span></label>
                  <select className="select" id="goal_priority" name="priority" defaultValue="A">
                    <option value="A">A — main goal, drives periodization &amp; taper</option>
                    <option value="B">B — tune-up race</option>
                    <option value="C">C — participation / training race</option>
                  </select>
                </div>
                <div className="field full">
                  <label className="label" htmlFor="goal_sport">Sport</label>
                  <select className="select" id="goal_sport" name="sport" defaultValue={settings.primarySport}>
                    {SPORT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_metric">Metric <span className="faint">(performance only)</span></label>
                  <input className="input" id="goal_metric" name="metric" placeholder="FTP / 10K time / distance km" />
                </div>
                <div className="field">
                  <label className="label" htmlFor="goal_target">Target value <span className="faint">(performance only)</span></label>
                  <input className="input" id="goal_target" name="target" type="number" step="0.1" placeholder="e.g. 280" />
                </div>
                <div className="field full">
                  <label className="label" htmlFor="goal_notes">Notes</label>
                  <textarea className="textarea" id="goal_notes" name="notes" placeholder="Course, travel, priorities, why this matters…" />
                </div>
                <div className="full row wrap">
                  <button className="btn btn-primary" type="submit"><IconPlus size={15} /> Save goal</button>
                  <span className="tiny faint">{connected ? 'Event goals are written to Intervals.icu immediately after you click Save; local goals stay in this app.' : 'Event goals need Intervals.icu connected; local performance/consistency goals can still be saved now.'}</span>
                </div>
              </form>
            )}
          </section>

          {/* Local goals */}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Performance &amp; consistency goals</div>
                <div className="card-sub">Coach-only targets kept locally (plus any legacy local event goals from earlier versions). They guide planning but are not written to Intervals.icu.</div>
              </div>
              <span className="badge">{localGoals.length} local</span>
            </div>
            {localGoals.length === 0 ? (
              <div className="empty">No local performance or consistency goals yet. Add one with the form on the left — no Intervals.icu write is needed.</div>
            ) : (
              <div className="stack-sm">
                {localGoals.map((g) => (
                  <div key={g.id} className="row between wrap" style={{ padding: '12px 13px', border: '1px solid var(--border-soft)', borderRadius: 12, background: 'rgba(10,16,23,0.5)', alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                      <div className="row wrap" style={{ gap: 7 }}>
                        <span className={`badge ${g.kind === 'performance' ? 'violet' : g.kind === 'event' ? 'amber' : 'cyan'}`}>{g.kind === 'event' ? 'Legacy local event' : titleCase(g.kind)}</span>
                        <span className="strong" style={{ fontSize: 15 }}>{g.title}</span>
                      </div>
                      <div className="tiny muted mt-8">
                        {g.date ? `${fmtDate(g.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${countdown(g.date, today)}` : 'No target date'}
                        {g.metric ? ` · ${g.metric}${g.target !== null && g.target !== undefined ? ` ${g.target}` : ''}` : ''}
                        {g.kind === 'event' && g.priority ? ` · priority ${g.priority}` : ''}
                        {g.kind === 'event' ? ' · not in Intervals.icu' : ' · coach-only'}
                      </div>
                      {g.notes ? <div className="small muted mt-8" style={{ whiteSpace: 'pre-wrap' }}>{g.notes}</div> : null}
                    </div>
                    <form action={deleteGoalAction}>
                      <input type="hidden" name="id" value={g.id} />
                      <button className="btn btn-xs btn-danger" type="submit">Remove local</button>
                    </form>
                  </div>
                ))}
              </div>
            )}
            <div className="notice info mt-12">
              <strong>Where should a goal live?</strong> Races, sportives and timed events belong in Intervals.icu as event goals so the whole calendar sees them. FTP, 5K/10K times, distance challenges and habit goals belong here as local goals.
            </div>
          </section>
        </div>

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
