import Link from 'next/link';
import { LogoMark } from './Icons';

export function BrandLockup({
  href,
  subtitle = 'Self-hosted · MIT',
  size = 'md',
}: {
  href?: string;
  subtitle?: string | null;
  size?: 'md' | 'lg';
}) {
  const inner = (
    <>
      <span className="brand-mark">
        <LogoMark size={size === 'lg' ? 30 : 25} />
      </span>
      <span className="brand-text">
        <span className="brand-name">
          Intervall<span className="brand-w">werk</span>
        </span>
        {subtitle ? <span className="brand-sub">{subtitle}</span> : null}
      </span>
    </>
  );
  if (href) {
    return (
      <Link href={href} className={`brand brand-${size}`} aria-label="Intervallwerk">
        {inner}
      </Link>
    );
  }
  return <div className={`brand brand-${size}`}>{inner}</div>;
}
