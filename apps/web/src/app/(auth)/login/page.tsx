import { redirect } from 'next/navigation';
import { loginAction } from '@/actions/auth';
import { AuthShell } from '@/components/AuthShell';
import { IconArrow } from '@/components/Icons';
import { hasAdmin, isAuthenticated } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!hasAdmin()) redirect('/setup');
  if (await isAuthenticated()) redirect('/');
  const params = await searchParams;
  return (
    <AuthShell>
      <div className="auth-form">
        <div className="auth-kicker">Welcome back</div>
        <h1 className="auth-title">Sign in to your workshop.</h1>
        <p className="auth-sub">
          Your training cockpit runs on this server. Enter the admin password to pick up where you
          left off.
        </p>
        {params.error ? <div className="notice err" style={{ marginBottom: 16 }}>Incorrect password. Try again.</div> : null}
        <form action={loginAction} className="stack">
          <div className="field">
            <label className="label" htmlFor="password">Admin password</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required autoFocus placeholder="••••••••" />
          </div>
          <button className="btn btn-primary btn-lg btn-block" type="submit">
            Sign in <IconArrow size={15} />
          </button>
        </form>
        <p className="auth-footnote">
          <span className="dot ok" /> Local single-athlete installation · no cloud account required
        </p>
      </div>
    </AuthShell>
  );
}
