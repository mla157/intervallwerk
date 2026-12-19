import type { ReactNode } from 'react';
import { BrandLockup } from './Brand';
import { IconCheck } from './Icons';

/**
 * Split-screen frame for login, first-run setup and error pages:
 * graphite brand panel with the interval-profile motif on the left,
 * warm paper form area on the right. Collapses to a stacked header on mobile.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <BrandLockup href="/" size="lg" subtitle="Self-hosted · MIT" />
        </div>
        <div className="auth-brand-body">
          <div className="eyebrow">Endurance coaching, off the cloud</div>
          <div className="auth-headline">
            Your intervals,
            <span className="accent">in gear.</span>
          </div>
          <p className="auth-brand-copy">
            Intervallwerk is a self-hosted training workshop for Intervals.icu — recovery-aware
            plans, weather-smart adjustments and a deterministic engine that always shows its
            reasoning.
          </p>
          <ul className="auth-points">
            <li>
              <span className="tick"><IconCheck size={11} /></span>
              <span>Plans up to 16 weeks ahead, adapted to readiness and feedback</span>
            </li>
            <li>
              <span className="tick"><IconCheck size={11} /></span>
              <span>Every Intervals.icu write waits for your explicit approval</span>
            </li>
            <li>
              <span className="tick"><IconCheck size={11} /></span>
              <span>Bring your own AI key — or run fully deterministic without one</span>
            </li>
          </ul>
          <svg className="auth-profile" viewBox="0 0 440 120" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="iw-profile-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FF5A1F" stopOpacity="0.34" />
                <stop offset="1" stopColor="#FF5A1F" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g stroke="rgba(255,255,255,0.07)" strokeWidth="1">
              <line x1="0" y1="24" x2="440" y2="24" />
              <line x1="0" y1="54" x2="440" y2="54" />
              <line x1="0" y1="84" x2="440" y2="84" />
            </g>
            <path
              d="M0 100 H44 V86 H64 V46 H112 V88 H136 V36 H196 V86 H220 V48 H270 V88 H294 V28 H352 V76 H372 V92 H408 V104 H440 V120 H0 Z"
              fill="url(#iw-profile-fill)"
            />
            <path
              className="auth-profile-line"
              d="M0 100 H44 V86 H64 V46 H112 V88 H136 V36 H196 V86 H220 V48 H270 V88 H294 V28 H352 V76 H372 V92 H408 V104 H440"
              stroke="#FF5A1F"
              strokeWidth="2.6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <g fill="#141512" stroke="#FAF8F2" strokeWidth="1.6">
              <circle cx="88" cy="46" r="3.4" />
              <circle cx="166" cy="36" r="3.4" />
              <circle cx="245" cy="48" r="3.4" />
              <circle cx="323" cy="28" r="3.4" />
            </g>
          </svg>
        </div>
        <div className="auth-brand-foot">
          <span>Intervallwerk</span>
          <span>Not affiliated with Intervals.icu</span>
        </div>
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  );
}
