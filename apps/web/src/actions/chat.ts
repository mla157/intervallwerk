'use server';

import { revalidatePath } from 'next/cache';
import { approveProposal, clearChatHistory, handleChatMessage, rejectProposal } from '@/lib/chat-service';
import { setState } from '@/lib/db';

function refresh() {
  for (const p of ['/coach', '/plan', '/', '/audit', '/history']) revalidatePath(p);
}

export async function sendChatAction(fd: FormData): Promise<void> {
  const message = String(fd.get('message') ?? '').trim();
  if (!message) return;
  await handleChatMessage(message);
  refresh();
}

export async function approveProposalAction(fd: FormData): Promise<void> {
  const id = Number(fd.get('id'));
  if (!Number.isFinite(id)) return;
  const res = await approveProposal(id);
  if (!res.ok) setState('proposal_error', res.error ?? 'Could not approve proposal');
  else setState('proposal_error', '');
  refresh();
}

export async function rejectProposalAction(fd: FormData): Promise<void> {
  const id = Number(fd.get('id'));
  if (!Number.isFinite(id)) return;
  rejectProposal(id);
  refresh();
}

export async function clearChatAction(): Promise<void> {
  clearChatHistory();
  refresh();
}
