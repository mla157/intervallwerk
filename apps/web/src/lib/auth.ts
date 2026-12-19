import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { audit, getState, setState } from './db';
import { createSessionToken, hashPassword, verifyPassword, verifySessionToken } from './crypto';

export const SESSION_COOKIE = 'coach_session';

type AuthGlobal = typeof globalThis & { __coachLoginFailures?: { count: number; until: number } };

export function hasAdmin(): boolean {
  return Boolean(getState('admin_password_hash'));
}

export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function requireAuth(): Promise<void> {
  if (!hasAdmin()) redirect('/setup');
  if (!(await isAuthenticated())) redirect('/login');
}

export async function requireApiAuth(): Promise<boolean> {
  return isAuthenticated();
}

export function setupAdmin(password: string): void {
  if (hasAdmin()) throw new Error('Admin account already exists');
  if (!password || password.length < 8) throw new Error('Password must be at least 8 characters');
  setState('admin_password_hash', hashPassword(password));
  audit('admin.setup', {}, 'auth');
}

export function checkLoginRateLimit(): void {
  const g = globalThis as AuthGlobal;
  const state = g.__coachLoginFailures;
  if (state && state.until > Date.now()) {
    const secs = Math.ceil((state.until - Date.now()) / 1000);
    throw new Error(`Too many attempts. Try again in ${secs}s.`);
  }
}

export function authenticate(password: string): boolean {
  const g = globalThis as AuthGlobal;
  checkLoginRateLimit();
  const stored = getState('admin_password_hash');
  const ok = Boolean(stored && verifyPassword(password, stored));
  if (ok) {
    g.__coachLoginFailures = { count: 0, until: 0 };
    audit('auth.login', {}, 'auth');
    return true;
  }
  const prev = g.__coachLoginFailures?.count ?? 0;
  const next = prev + 1;
  g.__coachLoginFailures = { count: next, until: next >= 5 ? Date.now() + 60_000 : 0 };
  return false;
}

export async function startSession(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(30), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 30 * 86_400,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
