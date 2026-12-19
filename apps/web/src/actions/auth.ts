'use server';

import { redirect } from 'next/navigation';
import { authenticate, endSession, hasAdmin, setupAdmin, startSession } from '@/lib/auth';

export async function loginAction(formData: FormData): Promise<void> {
  const password = String(formData.get('password') ?? '');
  if (!hasAdmin()) redirect('/setup');
  if (!authenticate(password)) redirect('/login?error=1');
  await startSession();
  redirect('/');
}

export async function setupAction(formData: FormData): Promise<void> {
  if (hasAdmin()) redirect('/login');
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 8) redirect('/setup?error=length');
  if (password !== confirm) redirect('/setup?error=match');
  try {
    setupAdmin(password);
  } catch {
    redirect('/setup?error=exists');
  }
  await startSession();
  redirect('/onboarding');
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect('/login');
}
