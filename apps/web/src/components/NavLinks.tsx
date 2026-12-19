'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconAudit, IconChat, IconHistory, IconPlan, IconSettings, IconTarget, IconToday } from './Icons';

const primary = [
  { href: '/', label: 'Today', Icon: IconToday },
  { href: '/plan', label: 'Plan', Icon: IconPlan },
  { href: '/goals', label: 'Goals & availability', Icon: IconTarget },
  { href: '/history', label: 'History & feedback', Icon: IconHistory },
  { href: '/coach', label: 'Coach chat', Icon: IconChat },
];

const secondary = [
  { href: '/settings', label: 'Settings & connections', Icon: IconSettings },
  { href: '/audit', label: 'Audit log', Icon: IconAudit },
];

export function NavLinks() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === '/' ? pathname === '/' || pathname === '/onboarding' : pathname === href || pathname.startsWith(href + '/'));
  return (
    <>
      <nav className="nav" aria-label="Primary">
        <div className="nav-section">Coaching</div>
        {primary.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={`nav-link${isActive(href) ? ' active' : ''}`}>
            <Icon size={17} />
            <span>{label}</span>
          </Link>
        ))}
        <div className="nav-section">System</div>
        {secondary.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={`nav-link${isActive(href) ? ' active' : ''}`}>
            <Icon size={17} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
