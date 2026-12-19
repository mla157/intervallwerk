import { redirect } from 'next/navigation';
import { loginAction } from '@/actions/auth';
import { IconBolt } from '@/components/Icons';
import { hasAdmin, isAuthenticated } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!hasAdmin()) redirect('/setup');
  if (await isAuthenticated()) redirect('/');
  const params = await searchParams;
  return (
    <div className="card auth-card">
      <div className="auth-logo"><IconBolt size={24} /></div>
      <h1 className="auth-title">Welcome back, athlete.</h1>
      <p className="auth-sub">Sign in to your self-hosted training cockpit.</p>
      {params.error ? <div className="notice err" style={{ marginBottom: 14 }}>Incorrect password. Try again.</div> : null}
      <form action={loginAction} className="stack">
        <div className="field">
          <label className="label" htmlFor="password">Admin password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required autoFocus placeholder="••••••••" />
        </div>
        <button className="btn btn-primary btn-block" type="submit">Sign in</button>
      </form>
      <p className="tiny faint mt-16">Local single-athlete installation. No cloud account required.</p>
    </div>
  );
}
