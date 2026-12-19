import Link from 'next/link';
import { logoutAction } from '@/actions/auth';
import { BrandLockup } from '@/components/Brand';
import { NavLinks } from '@/components/NavLinks';
import { IconLock, IconLogout } from '@/components/Icons';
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
        <BrandLockup href="/" subtitle="Self-hosted · MIT" />
        <NavLinks />
        <div className="sidebar-foot">
          <div className="sidebar-note">
            <span className="sidebar-note-icon"><IconLock size={13} /></span>
            <span><strong>Manual publish.</strong> Nothing reaches Intervals.icu without your approval.</span>
          </div>
          <Link href="/settings" className="connection-pill" title={icuOk ? `Connected as ${icu?.athlete_name ?? 'athlete'} — open Settings` : 'Connect Intervals.icu in Settings'}>
            <span className={`dot ${icuOk ? 'ok' : 'warn'}`} />
            <span className="connection-text">
              <span className="connection-label">Intervals.icu</span>
              <span className="connection-value">{icuOk ? (icu?.athlete_name ?? 'Connected') : 'Not connected'}</span>
            </span>
          </Link>
          <Link href="/settings#ai" className="connection-pill" title={aiOk ? 'AI provider reachable — open AI settings' : 'AI is optional — deterministic mode active'}>
            <span className={`dot ${aiOk ? 'ok' : ''}`} />
            <span className="connection-text">
              <span className="connection-label">AI copilot</span>
              <span className="connection-value">{aiOk ? (ai?.model ?? ai?.provider) : 'Optional · off'}</span>
            </span>
          </Link>
          <form action={logoutAction}>
            <button className="sidebar-signout" type="submit">
              <IconLogout size={15} /> Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
