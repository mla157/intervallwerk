import { logoutAction } from '@/actions/auth';
import { NavLinks } from '@/components/NavLinks';
import { IconLogout, LogoMark } from '@/components/Icons';
import { requireAuth } from '@/lib/auth';
import { get } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireAuth();
  const icu = get<{ status: string; athlete_name: string | null }>('SELECT status, athlete_name FROM intervals_connection WHERE id = 1');
  const ai = get<{ provider: string; model: string; status: string }>('SELECT provider, model, status FROM ai_connections WHERE id = 1');
  const icuOk = icu?.status === 'connected';
  const aiOk = ai?.status === 'connected' || ai?.status === 'ok';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><LogoMark size={23} /></div>
          <div>
            <div className="brand-name">Intervals AI Coach</div>
            <div className="brand-sub">Self-hosted · MIT</div>
          </div>
        </div>
        <NavLinks />
        <div className="sidebar-foot">
          <div className="connection-pill" title={icuOk ? `Connected as ${icu?.athlete_name ?? 'athlete'}` : 'Connect Intervals.icu in Settings'}>
            <span className={`dot ${icuOk ? 'ok' : 'warn'}`} />
            <span>{icuOk ? `Intervals.icu · ${icu?.athlete_name ?? 'connected'}` : 'Intervals.icu not connected'}</span>
          </div>
          <div className="connection-pill" title={aiOk ? 'AI provider reachable' : 'AI optional — deterministic fallback active'}>
            <span className={`dot ${aiOk ? 'ok' : ''}`} />
            <span>{aiOk ? `AI · ${ai?.model ?? ai?.provider}` : 'AI · not configured (optional)'}</span>
          </div>
          <form action={logoutAction}>
            <button className="btn btn-ghost btn-sm btn-block" type="submit" style={{ justifyContent: 'flex-start' }}>
              <IconLogout size={15} /> Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
