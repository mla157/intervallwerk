import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 18, children, ...props }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

/**
 * Intervallwerk mark — "the interval W": four rounded efforts separated by
 * recovery gaps, rising left to right. Works from favicon (16px) to splash.
 */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M11.8 13.2 L16.2 32.2" stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" />
      <path d="M20 30.4 L23.3 21.6" stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" />
      <path d="M24.7 21.6 L28 30.4" stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" />
      <path d="M31.8 32.2 L36.2 10.8" stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" />
    </svg>
  );
}

export const IconToday = (p: P) => (
  <Base {...p}><path d="M12 3v3" /><path d="M5.6 5.6l2.1 2.1" /><path d="M3 12h3" /><path d="M18.4 5.6l-2.1 2.1" /><path d="M21 12h-3" /><path d="M7.5 17.5a6.5 6.5 0 1 1 9 0" /><path d="M12 13l3-4" /></Base>
);
export const IconPlan = (p: P) => (
  <Base {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /><path d="M8 14h2M14 14h2M8 17.5h2M14 17.5h2" /></Base>
);
export const IconTarget = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></Base>
);
export const IconHistory = (p: P) => (
  <Base {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" /><path d="M3.5 4v4.5H8" /><path d="M12 8v4.5l3 2" /></Base>
);
export const IconChat = (p: P) => (
  <Base {...p}><path d="M20 15a3 3 0 0 1-3 3H9l-5 3v-3.5A3 3 0 0 1 4 15V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3z" /><path d="M8 9h8M8 12.5h5" /></Base>
);
export const IconSettings = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></Base>
);
export const IconAudit = (p: P) => (
  <Base {...p}><path d="M9 4h9a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2z" /><path d="M9 4V3h6v1" /><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4" /></Base>
);
export const IconLogout = (p: P) => (
  <Base {...p}><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M15 8l4 4-4 4M19 12H9" /></Base>
);
export const IconWeather = (p: P) => (
  <Base {...p}><path d="M17.5 18H7a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5z" /></Base>
);
export const IconBolt = (p: P) => (
  <Base {...p}><path d="M13 2.5L4.5 13H11l-1 8.5L19.5 10H13z" /></Base>
);
export const IconLock = (p: P) => (
  <Base {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></Base>
);
export const IconCheck = (p: P) => (
  <Base {...p}><path d="M4.5 12.5l5 5 10-10.5" /></Base>
);
export const IconRefresh = (p: P) => (
  <Base {...p}><path d="M20 11a8 8 0 0 0-14.9-3M4 5v3h3" /><path d="M4 13a8 8 0 0 0 14.9 3M20 19v-3h-3" /></Base>
);
export const IconArrow = (p: P) => (
  <Base {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Base>
);
export const IconSpark = (p: P) => (
  <Base {...p}><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z" /><path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z" /></Base>
);
export const IconPlus = (p: P) => (
  <Base {...p}><path d="M12 5v14M5 12h14" /></Base>
);
