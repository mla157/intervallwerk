import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/crypto';
import { SESSION_COOKIE } from '@/lib/auth';
import { runScheduledTick } from '@/lib/scheduler';

export const dynamic = 'force-dynamic';

/**
 * Optional external cron hook. Protect with CRON_SECRET (Bearer) or an authenticated session.
 * The app also runs an in-process scheduler every 15 minutes unless ENABLE_SCHEDULER=false.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') ?? '';
  const store = await cookies();
  const sessionOk = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  const secretOk = Boolean(secret && auth === `Bearer ${secret}`);
  if (!sessionOk && !secretOk) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!secret && !sessionOk) return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 403 });
  const result = await runScheduledTick(true);
  return NextResponse.json({ ok: result.errors.length === 0, ...result });
}
