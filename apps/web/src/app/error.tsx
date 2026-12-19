'use client';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <div className="eyebrow">Something went wrong</div>
        <h1 className="auth-title">The coach hit a snag.</h1>
        <p className="auth-sub">Nothing was published to Intervals.icu by this error. Try again — if it persists, check the server logs or your connection settings.</p>
        <div className="notice err" style={{ marginBottom: 14 }}>{error.message || 'Unexpected error'}</div>
        <button className="btn btn-primary" type="button" onClick={() => reset()}>Try again</button>
      </div>
    </div>
  );
}
