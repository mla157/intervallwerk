export function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function fmtDate(dateStr: string | null | undefined, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
  if (!dateStr) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(parseDate(dateStr));
  } catch {
    return dateStr;
  }
}

export function fmtLongDate(dateStr: string): string {
  return fmtDate(dateStr, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function fmtDuration(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  const total = Math.round(Number(min));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function fmtDurationSec(sec: number | null | undefined): string {
  if (!sec) return '—';
  return fmtDuration(Math.round(sec / 60));
}

export function fmtTemp(c: number | null | undefined, unit: 'C' | 'F' = 'C'): string {
  if (c === null || c === undefined || Number.isNaN(c)) return '—';
  if (unit === 'F') return `${Math.round(c * 9 / 5 + 32)}°F`;
  return `${Math.round(c)}°C`;
}

export function fmtNumber(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return Number(n).toFixed(digits);
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 'never';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function titleCase(s: string): string {
  return s.replace(/(^|[\s_-])\w/g, (m) => m.toUpperCase()).replace(/[_-]/g, ' ');
}

export function pct(n: number, total: number): number {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((n / total) * 100)));
}

export function jsonPretty(v: unknown): string {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}
