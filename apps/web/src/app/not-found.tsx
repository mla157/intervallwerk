import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <div className="eyebrow">404</div>
        <h1 className="auth-title">That page is off the back.</h1>
        <p className="auth-sub">The page you were looking for does not exist.</p>
        <Link href="/" className="btn btn-primary">Back to Today</Link>
      </div>
    </div>
  );
}
