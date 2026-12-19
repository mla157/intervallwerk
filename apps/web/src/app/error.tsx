'use client';

import { AuthShell } from '@/components/AuthShell';
import { IconRefresh } from '@/components/Icons';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <AuthShell>
      <div className="auth-form">
        <div className="auth-kicker">Something went wrong</div>
        <h1 className="auth-title">The workshop hit a snag.</h1>
        <p className="auth-sub">
          Nothing was published to Intervals.icu by this error. Try again — if it persists, check the
          server logs or your connection settings.
        </p>
        <div className="notice err" style={{ marginBottom: 16 }}>{error.message || 'Unexpected error'}</div>
        <button className="btn btn-primary btn-lg" type="button" onClick={() => reset()}><IconRefresh size={15} /> Try again</button>
      </div>
    </AuthShell>
  );
}
