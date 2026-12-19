import Link from 'next/link';
import { connectIntervalsAction, generatePlanAction, saveAiAction, saveGoalAction } from '@/actions/coach';
import { AiProviderFields } from '@/components/AiProviderFields';
import { IconArrow, IconCheck, IconSpark } from '@/components/Icons';
import { getAiConnection } from '@/lib/ai-service';
import { all, addDays, localDateString } from '@/lib/db';
import { getIntervalsConnection, getWeatherConfigLocations } from '@/lib/intervals-service';
import { getSettings, SPORT_OPTIONS, WEEKDAY_NAMES } from '@/lib/settings';
import { timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ connect?: string }> }) {
  const params = await searchParams;
  const icu = getIntervalsConnection();
  const icuConnected = icu?.status === 'connected' && Boolean(icu.api_key_encrypted);
  const ai = getAiConnection();
  const goals = all<{ id: number; title: string; kind: string; date: string | null; priority: string | null }>('SELECT id, title, kind, date, priority FROM goals ORDER BY date IS NULL, date ASC');
  const settings = getSettings();
  const weatherLocations = getWeatherConfigLocations();
  const aiConnected = ai?.status === 'connected';

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Setup guide</div>
          <h1 className="page-title">Let&apos;s get your coach ready</h1>
          <p className="page-sub">Four short steps. Everything except Intervals.icu is optional — the planner, readiness and weather rules work without an AI provider.</p>
        </div>
        <div className="top-actions">
          <Link href="/settings" className="btn btn-sm">Open full settings</Link>
        </div>
      </div>

      <div className="grid onboarding-steps">
        {/* Step 1 */}
        <section className="card card-pad step-card">
          <div className="card-head">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className="step-num done">1</span>
              <div>
                <div className="card-title">Admin account</div>
                <div className="card-sub">Your single-athlete local account is ready.</div>
              </div>
            </div>
            <span className="badge green"><IconCheck size={12} /> Complete</span>
          </div>
        </section>

        {/* Step 2 */}
        <section className="card card-pad step-card">
          <div className="card-head">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className={`step-num${icuConnected ? ' done' : ''}`}>2</span>
              <div>
                <div className="card-title">Connect Intervals.icu</div>
                <div className="card-sub">Settings → Developer Settings → API key. The key is stored encrypted and only sent to Intervals.icu.</div>
              </div>
            </div>
            {icuConnected ? <span className="badge green"><IconCheck size={12} /> {icu?.athlete_name ?? 'Connected'}</span> : <span className="badge amber">Required</span>}
          </div>
          {icuConnected ? (
            <div className="notice ok">
              Connected as <strong>{icu?.athlete_name}</strong>. Last sync {timeAgo(icu?.last_sync_at)}. Weather locations found: {weatherLocations.length}.
              {weatherLocations.length === 0 ? ' You can add a forecast location in Intervals.icu later, or use manual weather tags.' : ''}
            </div>
          ) : (
            <>
              {params.connect === 'failed' ? <div className="notice err" style={{ marginBottom: 12 }}>Connection failed. Check the API key and try again.</div> : null}
              <form action={connectIntervalsAction} className="row wrap" style={{ alignItems: 'flex-end' }}>
                <input type="hidden" name="redirect_to" value="/onboarding" />
                <div className="field" style={{ flex: '1 1 320px' }}>
                  <label className="label" htmlFor="api_key">Intervals.icu personal API key</label>
                  <input className="input" id="api_key" name="api_key" type="password" placeholder="Paste API key" autoComplete="off" required />
                </div>
                <button className="btn btn-primary" type="submit">Test &amp; connect</button>
              </form>
              <p className="tiny faint mt-8">Use a personal key for your own athlete data only. Strava-sourced activities appear as stubs via the API — connect devices directly to Intervals.icu where possible.</p>
            </>
          )}
        </section>

        {/* Step 3 */}
        <section className="card card-pad step-card">
          <div className="card-head">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className={`step-num${aiConnected ? ' done' : ''}`}>3</span>
              <div>
                <div className="card-title">Bring your own AI <span className="muted" style={{ fontWeight: 500 }}>(optional)</span></div>
                <div className="card-sub">Use OpenCode Go through the optional companion go-proxy, OpenCode Console, any OpenAI-compatible API, or local Ollama.</div>
              </div>
            </div>
            {aiConnected ? <span className="badge green"><IconCheck size={12} /> {ai?.model}</span> : ai?.status === 'error' ? <span className="badge red">Test failed</span> : <span className="badge">Optional</span>}
          </div>
          {ai?.last_error && ai.status === 'error' ? <div className="notice err" style={{ marginBottom: 12 }}>{ai.last_error}</div> : null}
          <form action={saveAiAction} className="stack">
            <AiProviderFields initialProvider={ai?.provider ?? 'opencode-go'} initialBaseUrl={ai?.base_url ?? ''} initialModel={ai?.model ?? 'deepseek-v4.1-flash'} hasExistingKey={Boolean(ai?.api_key_encrypted)} />
            <div className="row wrap">
              <button className="btn btn-primary" type="submit">Save &amp; test AI</button>
              <span className="tiny muted">Saving runs a lightweight models check. You can change this at any time in Settings.</span>
            </div>
          </form>
        </section>

        {/* Step 4 */}
        <section className="card card-pad step-card">
          <div className="card-head">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <span className={`step-num${goals.length ? ' done' : ''}`}>4</span>
              <div>
                <div className="card-title">Goals &amp; first plan</div>
                <div className="card-sub">Start with a goal or go straight to a plan. You can refine availability, fixed sessions and preferences afterwards.</div>
              </div>
            </div>
            <span className="badge lime">Plan max 16 weeks</span>
          </div>
          <div className="grid cols-2">
            <div>
              <div className="strong" style={{ marginBottom: 8 }}>Add a goal (A/B/C event or performance target)</div>
              {goals.length ? (
                <div className="stack-sm" style={{ marginBottom: 12 }}>
                  {goals.map((g) => (
                    <div key={g.id} className="row between">
                      <span><span className="badge lime" style={{ marginRight: 6 }}>{g.kind === 'event' ? `${g.priority ?? 'A'} event` : g.kind}</span>{g.title}{g.date ? ` · ${g.date}` : ''}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              <form action={saveGoalAction} className="stack-sm">
                <input type="hidden" name="kind" value="event" />
                <div className="form-grid">
                  <div className="field full">
                    <label className="label" htmlFor="goal_title">Goal title</label>
                    <input className="input" id="goal_title" name="title" placeholder="e.g. Spring Gran Fondo" required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="goal_date">Date</label>
                    <input className="input" id="goal_date" name="date" type="date" defaultValue={addDays(localDateString(), 84)} />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="goal_priority">Priority</label>
                    <select className="select" id="goal_priority" name="priority" defaultValue="A">
                      <option value="A">A — main goal</option>
                      <option value="B">B — tune-up</option>
                      <option value="C">C — participation</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="goal_sport">Sport</label>
                    <select className="select" id="goal_sport" name="sport" defaultValue="Ride">
                      {SPORT_OPTIONS.slice(0, 9).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                  <div className="field" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn" type="submit">Add goal</button>
                  </div>
                </div>
              </form>
            </div>
            <div className="stack">
              <div>
                <div className="strong" style={{ marginBottom: 8 }}>Your current setup</div>
                <div className="stack-sm small">
                  <div className="row between"><span className="muted">Primary sport</span><span>{SPORT_OPTIONS.find((s) => s.value === settings.primarySport)?.label ?? settings.primarySport}</span></div>
                  <div className="row between"><span className="muted">Planned weeks</span><span>{settings.horizonWeeks} of 16 max</span></div>
                  <div className="row between"><span className="muted">Rest day</span><span>{settings.restDay === null ? 'Flexible' : WEEKDAY_NAMES[settings.restDay]}</span></div>
                  <div className="row between"><span className="muted">Hard days / week</span><span>max {settings.maxHardDays}</span></div>
                  <div className="row between"><span className="muted">Weather adjustments</span><span>{settings.weatherEnabled ? 'On' : 'Off'}</span></div>
                </div>
                <Link href="/goals" className="btn btn-sm btn-ghost mt-12">Edit goals, availability &amp; fixed sessions <IconArrow size={14} /></Link>
              </div>
              <div className="divider" />
              <form action={generatePlanAction} className="stack">
                <input type="hidden" name="weeks" value={settings.horizonWeeks} />
                <div>
                  <div className="strong">Generate your first draft plan</div>
                  <div className="tiny muted mt-8">Creates {settings.horizonWeeks} week{settings.horizonWeeks === 1 ? '' : 's'} of drafts (you can pick 1–16 weeks later). Nothing reaches Intervals.icu until you approve it.</div>
                </div>
                <button className="btn btn-primary" type="submit" disabled={!icuConnected}><IconSpark size={15} /> Generate draft plan</button>
                {!icuConnected ? <span className="tiny muted">Connect Intervals.icu first to load your zones and calendar.</span> : null}
              </form>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
