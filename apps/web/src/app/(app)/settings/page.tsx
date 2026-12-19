import Link from 'next/link';
import {
  connectIntervalsAction,
  disconnectIntervalsAction,
  saveAiAction,
  saveWeatherSettingsAction,
  syncNowAction,
  testAiAction,
} from '@/actions/coach';
import { AiProviderFields } from '@/components/AiProviderFields';
import { IconCheck, IconRefresh, IconSpark, IconWeather } from '@/components/Icons';
import { getAiConnection, getAiUsage } from '@/lib/ai-service';
import { getJsonState, getState } from '@/lib/db';
import { getIntervalsConnection, getWeatherConfigLocations, getWeatherState, type SyncSummary } from '@/lib/intervals-service';
import { getSettings, WEEKDAY_NAMES } from '@/lib/settings';
import { timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ connect?: string }> }) {
  const params = await searchParams;
  const icu = getIntervalsConnection();
  const ai = getAiConnection();
  const settings = getSettings();
  const locations = getWeatherConfigLocations();
  const weather = getWeatherState();
  const lastSync = getJsonState<SyncSummary | null>('last_sync_summary', null);
  const flashError = getState('flash_error');
  const aiUsage = getAiUsage();
  const icuConnected = icu?.status === 'connected' && Boolean(icu.api_key_encrypted);
  const weatherSlots = weather.locations.reduce((n, loc) => n + (loc.slots?.length ?? 0), 0);

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">System</div>
          <h1 className="page-title">Settings &amp; connections</h1>
          <p className="page-sub">Connect Intervals.icu, choose your AI provider, tune weather adjustments and manage your local data.</p>
        </div>
        <div className="top-actions">
          <Link href="/onboarding" className="btn btn-sm">Setup guide</Link>
        </div>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        {params.connect === 'ok' ? <div className="notice ok">Intervals.icu connected successfully.</div> : null}
        {params.connect === 'failed' ? <div className="notice err">{flashError || 'Could not connect to Intervals.icu.'}</div> : null}

        <div className="grid cols-2">
          {/* Intervals.icu */}
          <section className="card card-pad" id="intervals">
            <div className="card-head">
              <div>
                <div className="card-title">Intervals.icu</div>
                <div className="card-sub">System of record for activities, wellness, zones, calendar and weather forecast.</div>
              </div>
              {icuConnected ? <span className="badge green"><IconCheck size={12} /> Connected</span> : <span className="badge amber">Not connected</span>}
            </div>
            {icuConnected ? (
              <div className="stack">
                <div className="grid cols-2">
                  <div className="stat"><div className="stat-label">Athlete</div><div className="stat-value" style={{ fontSize: 18 }}>{icu?.athlete_name ?? '—'}</div><div className="stat-note">ID {icu?.athlete_id ?? '—'} · {icu?.timezone ?? 'timezone n/a'}</div></div>
                  <div className="stat"><div className="stat-label">Last sync</div><div className="stat-value" style={{ fontSize: 18 }}>{timeAgo(icu?.last_sync_at)}</div><div className="stat-note">{icu?.last_error ? `Last error: ${icu.last_error}` : 'Sync runs every 30–60 min'}</div></div>
                </div>
                {lastSync ? (
                  <div className={`notice ${lastSync.ok ? 'ok' : 'err'}`}>
                    {lastSync.ok ? `Last sync: ${lastSync.activities} activities, ${lastSync.wellness} wellness days, ${lastSync.events} calendar events, ${lastSync.matched} matched workouts.` : `Sync error: ${lastSync.error}`}
                    {lastSync.warnings?.length ? <div className="tiny mt-8">{lastSync.warnings.join(' · ')}</div> : null}
                  </div>
                ) : null}
                <div className="row wrap">
                  <form action={syncNowAction}><button className="btn btn-primary" type="submit"><IconRefresh size={15} /> Sync now</button></form>
                  <form action={disconnectIntervalsAction}><button className="btn btn-danger" type="submit">Disconnect</button></form>
                </div>
                <details className="fold">
                  <summary className="btn btn-ghost btn-sm">Replace API key</summary>
                  <form action={connectIntervalsAction} className="row wrap" style={{ alignItems: 'flex-end' }}>
                    <input type="hidden" name="redirect_to" value="/settings" />
                    <div className="field" style={{ flex: '1 1 240px' }}>
                      <label className="label" htmlFor="replace_key">New personal API key</label>
                      <input className="input" id="replace_key" name="api_key" type="password" autoComplete="off" required />
                    </div>
                    <button className="btn" type="submit">Test &amp; replace</button>
                  </form>
                </details>
              </div>
            ) : (
              <form action={connectIntervalsAction} className="stack">
                <input type="hidden" name="redirect_to" value="/settings" />
                <div className="field">
                  <label className="label" htmlFor="api_key">Intervals.icu personal API key</label>
                  <input className="input" id="api_key" name="api_key" type="password" placeholder="Settings → Developer Settings → API key" autoComplete="off" required />
                </div>
                <div><button className="btn btn-primary" type="submit">Test, save &amp; sync</button></div>
                <p className="tiny muted">Single-athlete self-host only. Strava-sourced activities are stubs via the API; connect devices directly to Intervals.icu where possible. Garmin-sourced data may be restricted by current agreements.</p>
              </form>
            )}
          </section>

          {/* AI */}
          <section className="card card-pad" id="ai">
            <div className="card-head">
              <div>
                <div className="card-title">AI provider — bring your own key</div>
                <div className="card-sub">Optional. The planner, readiness, weather rules and manual publishing work without AI. AI adds chat, explanations and coaching copy.</div>
              </div>
              {ai?.status === 'connected' ? <span className="badge green"><IconCheck size={12} /> {ai.model}</span> : ai?.status === 'error' ? <span className="badge red">Test failed</span> : <span className="badge">Not tested</span>}
            </div>
            {ai?.last_error && ai.status === 'error' ? <div className="notice err" style={{ marginBottom: 12 }}>{ai.last_error}</div> : null}
            <form action={saveAiAction} className="stack">
              <AiProviderFields initialProvider={ai?.provider ?? 'opencode-go'} initialBaseUrl={ai?.base_url ?? ''} initialModel={ai?.model ?? 'deepseek-v4.1-flash'} hasExistingKey={Boolean(ai?.api_key_encrypted)} />
              <div className="row wrap">
                <button className="btn btn-primary" type="submit"><IconSpark size={15} /> Save &amp; test</button>
              </div>
            </form>
            <div className="divider" />
            <div className="row between wrap">
              <div className="tiny muted">
                {aiUsage.calls > 0 ? `${aiUsage.calls} AI calls · ${aiUsage.promptTokens.toLocaleString()} in / ${aiUsage.completionTokens.toLocaleString()} out tokens` : 'No AI calls yet.'}
                {ai?.last_tested_at ? ` · tested ${timeAgo(ai.last_tested_at)}` : ''}
              </div>
              <form action={testAiAction}><button className="btn btn-sm" type="submit">Test connection</button></form>
            </div>
            <p className="tiny faint mt-8">Keys are encrypted at rest and never sent to the browser. For OpenCode Go, the key goes only to the companion <span className="mono">go-proxy</span> service you run separately, which adds <span className="mono">x-opencode-session</span> and an honest client User-Agent. Go is intended for coding agents and monitored for abuse — OpenCode Console pay-as-you-go or Ollama avoid that ambiguity.</p>
          </section>
        </div>

        {/* Weather */}
        <section className="card card-pad" id="weather">
          <div className="card-head">
            <div>
              <div className="card-title"><IconWeather size={16} /> Weather adjustments</div>
              <div className="card-sub">Forecast-driven, sport-aware adjustments. Only keep / ease / relocate / shorten / downgrade — never extra load, never auto-published.</div>
            </div>
            <span className="badge cyan">{weatherSlots} forecast slots cached</span>
          </div>
          <form action={saveWeatherSettingsAction} className="stack">
            <div className="form-grid">
              <div className="field">
                <label className="check"><input type="checkbox" name="weather_enabled" defaultChecked={settings.weatherEnabled} /> Enable weather adjustments</label>
                <span className="tiny muted mt-8">Applies only inside the forecast window from Intervals.icu. Manual tags work on Today even when disabled or unavailable.</span>
              </div>
              <div className="field">
                <label className="label" htmlFor="weather_location_id">Forecast location (from Intervals.icu)</label>
                <select className="select" id="weather_location_id" name="weather_location_id" defaultValue={settings.weatherForecastLocationId ?? ''}>
                  <option value="">Auto — first enabled location</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id ?? ''}>{loc.label || loc.location || `Location ${loc.id}`}{loc.enabled === false ? ' (disabled)' : ''}</option>
                  ))}
                </select>
                {locations.length === 0 ? <span className="tiny warn mt-8">No forecast locations found. Add one in Intervals.icu weather settings or use manual weather tags.</span> : null}
              </div>
              <div className="field">
                <label className="label" htmlFor="weather_sensitivity">Heat/cold sensitivity</label>
                <select className="select" id="weather_sensitivity" name="weather_sensitivity" defaultValue={settings.weatherSensitivity}>
                  <option value="low">Low — shifts heat thresholds +3 °C, cold +2 °C</option>
                  <option value="standard">Standard — recommended defaults</option>
                  <option value="high">High — shifts heat thresholds −3 °C, cold −2 °C</option>
                </select>
                <span className="tiny muted mt-8">Lightning/thunderstorm and ice rules are never relaxed by sensitivity.</span>
              </div>
              <div className="field">
                <label className="label" htmlFor="default_start_time">Typical training start time</label>
                <input className="input" id="default_start_time" name="default_start_time" type="time" defaultValue={settings.defaultStartTime} />
                <span className="tiny muted mt-8">Used to pick the closest 3-hourly forecast slot when a session has no explicit time.</span>
              </div>
              <div className="field">
                <label className="label" htmlFor="unit_temp">Temperature display</label>
                <select className="select" id="unit_temp" name="unit_temp" defaultValue={settings.unitTemp}>
                  <option value="C">Celsius (°C)</option>
                  <option value="F">Fahrenheit (°F)</option>
                </select>
              </div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" type="submit">Save weather settings</button>
              </div>
            </div>
          </form>
          {weather.fetchedAt ? (
            <p className="tiny faint mt-12">Forecast fetched {timeAgo(weather.fetchedAt)}. [{weather.locations.map((l) => l.label || l.location).filter(Boolean).join(', ') || 'no locations'}]. Days without forecast data are never adjusted automatically.</p>
          ) : (
            <p className="tiny faint mt-12">No forecast cached yet. Run <strong>Sync now</strong> above. Rules are conservative coaching heuristics, not medical advice.</p>
          )}
        </section>

        {/* Data & privacy */}
        <section className="card card-pad">
          <div className="card-head">
            <div>
              <div className="card-title">Data, privacy &amp; disclaimers</div>
              <div className="card-sub">Everything is stored locally in SQLite. No telemetry, no analytics, no third-party cloud.</div>
            </div>
            <a className="btn btn-sm" href="/api/export" download>Export JSON</a>
          </div>
          <div className="grid cols-2">
            <div className="stack-sm small muted">
              <p><strong className="c-lime">Secrets:</strong> Intervals.icu and AI API keys are encrypted with AES-256-GCM using a key derived from <span className="mono">APP_SECRET</span> (or a generated secret in the data directory). Back up the data volume and secret together.</p>
              <p><strong className="c-lime">What leaves this server:</strong> requests to Intervals.icu and to the AI provider you configure. AI receives only a minimized training snapshot when you use AI features.</p>
              <p><strong className="c-lime">Manual approval:</strong> nothing is ever written to Intervals.icu without your explicit approval in the app — including weather, chat and weekly roll-forward changes.</p>
            </div>
            <div className="stack-sm small muted">
              <p><strong className="c-lime">Not medical advice:</strong> readiness, heat/cold, illness and return-to-train guidance are coaching heuristics, not diagnosis or treatment. Stop if something feels wrong and consult a professional when appropriate.</p>
              <p><strong className="c-lime">Single athlete:</strong> this installation is designed for one athlete&apos;s personal API key. Multi-user distribution requires OAuth under Intervals.icu API terms.</p>
              <p><strong className="c-lime">Unofficial:</strong> not affiliated with or endorsed by Intervals.icu. MIT licensed.</p>
            </div>
          </div>
        </section>

        <div className="tiny faint">Plan day: {WEEKDAY_NAMES[settings.planDay]} — weekly drafts are generated locally and never auto-published. Max horizon 16 weeks.</div>
      </div>
    </>
  );
}
