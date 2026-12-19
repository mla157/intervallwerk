import { redirect } from 'next/navigation';
import { setupAction } from '@/actions/auth';
import { IconBolt, IconCheck } from '@/components/Icons';
import { hasAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const messages: Record<string, string> = {
  length: 'Password must be at least 8 characters long.',
  match: 'Passwords do not match.',
  exists: 'An admin account already exists. Please sign in instead.',
};

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (hasAdmin()) redirect('/login');
  const params = await searchParams;
  const error = params.error ? messages[params.error] ?? 'Setup failed. Try again.' : null;
  return (
    <div className="card auth-card wide">
      <div className="auth-logo"><IconBolt size={24} /></div>
      <div className="eyebrow">First-run setup</div>
      <h1 className="auth-title">Your coach. Your server. Your data.</h1>
      <p className="auth-sub">
        Create the single admin account for this installation. Next you&apos;ll connect Intervals.icu with your personal API key and pick your AI provider.
      </p>
      <div className="progress-steps">
        <div className="progress-step done"><span className="num">1</span> Admin account</div>
        <div className="progress-step"><span className="num">2</span> Intervals.icu</div>
        <div className="progress-step"><span className="num">3</span> AI provider</div>
        <div className="progress-step"><span className="num">4</span> Goals &amp; plan</div>
      </div>
      {error ? <div className="notice err" style={{ marginBottom: 14 }}>{error}</div> : null}
      <form action={setupAction} className="stack">
        <div className="field">
          <label className="label" htmlFor="password">Admin password</label>
          <input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required autoFocus placeholder="At least 8 characters" />
        </div>
        <div className="field">
          <label className="label" htmlFor="confirm">Confirm password</label>
          <input className="input" id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required placeholder="Repeat password" />
        </div>
        <button className="btn btn-primary btn-block" type="submit"><IconCheck size={16} /> Create account &amp; continue</button>
      </form>
      <div className="notice info mt-16">
        <strong>Self-hosted &amp; free.</strong> MIT licensed. Intervals.icu and AI keys are encrypted at rest on this server. Nothing is sent anywhere except Intervals.icu and the AI provider you choose.
      </div>
    </div>
  );
}
