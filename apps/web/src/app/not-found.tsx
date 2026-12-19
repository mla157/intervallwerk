import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { IconArrow } from '@/components/Icons';

export default function NotFound() {
  return (
    <AuthShell>
      <div className="auth-form">
        <div className="auth-kicker">404 — off the back</div>
        <h1 className="auth-title">That page is off the back.</h1>
        <p className="auth-sub">The page you were looking for does not exist or has been moved.</p>
        <Link href="/" className="btn btn-primary btn-lg">Back to Today <IconArrow size={15} /></Link>
      </div>
    </AuthShell>
  );
}
