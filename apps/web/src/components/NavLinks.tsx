'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { IconAudit, IconBolt, IconChat, IconHistory, IconPlan, IconSettings, IconTarget, IconToday } from './Icons';

const primary = [
  { href: '/', label: 'Today', title: 'Today', Icon: IconToday },
  { href: '/plan', label: 'Plan', title: 'Training plan', Icon: IconPlan },
  { href: '/goals', label: 'Goals', title: 'Goals & availability', Icon: IconTarget },
  { href: '/history', label: 'History', title: 'History & feedback', Icon: IconHistory },
  { href: '/coach', label: 'Coach', title: 'Coach chat', Icon: IconChat },
];

const secondary = [
  { href: '/settings', label: 'Settings', title: 'Settings & connections', Icon: IconSettings },
  { href: '/onboarding', label: 'Setup guide', title: 'Setup guide', Icon: IconBolt },
  { href: '/audit', label: 'Audit log', title: 'Audit log', Icon: IconAudit },
];

export function NavLinks() {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/'));

  // On narrow screens the sidebar becomes a horizontal scroller: keep the
  // current page's pill visible after navigation.
  useEffect(() => {
    const nav = navRef.current;
    const scroller = nav?.closest('.sidebar') as HTMLElement | null;
    if (!nav || !scroller || scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const active = nav.querySelector<HTMLElement>('.nav-link.active');
    if (!active) return;
    const s = scroller.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    if (a.left < s.left + 56 || a.right > s.right - 12) {
      scroller.scrollTo({ left: scroller.scrollLeft + (a.left - s.left) - 16, behavior: 'smooth' });
    }
  }, [pathname]);

  return (
    <nav ref={navRef} className="nav" aria-label="Primary">
      <div className="nav-section">Coaching</div>
      {primary.map(({ href, label, title, Icon }) => (
        <Link
          key={href}
          href={href}
          title={title}
          aria-current={isActive(href) ? 'page' : undefined}
          className={`nav-link${isActive(href) ? ' active' : ''}`}
        >
          <Icon size={18} />
          <span>{label}</span>
        </Link>
      ))}
      <div className="nav-section">System</div>
      {secondary.map(({ href, label, title, Icon }) => (
        <Link
          key={href}
          href={href}
          title={title}
          aria-current={isActive(href) ? 'page' : undefined}
          className={`nav-link${isActive(href) ? ' active' : ''}`}
        >
          <Icon size={18} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
