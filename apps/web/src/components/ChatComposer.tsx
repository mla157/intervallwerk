'use client';

import { useRef } from 'react';
import { sendChatAction } from '@/actions/chat';
import { IconSpark } from './Icons';

const SUGGESTIONS = [
  'Give me today’s snapshot',
  'Why is my readiness amber today?',
  'It’s 33 °C — should I ride outside?',
  'What should I focus on in my next session?',
];

export function ChatComposer() {
  const ref = useRef<HTMLTextAreaElement>(null);

  function fill(text: string) {
    const el = ref.current;
    if (!el) return;
    el.value = text;
    el.focus();
    el.setSelectionRange(text.length, text.length);
  }

  return (
    <form action={sendChatAction} className="chat-form mt-16">
      <label className="sr-only" htmlFor="message">Message your coach</label>
      <div className="chat-composer">
        <textarea
          ref={ref}
          className="textarea"
          id="message"
          name="message"
          placeholder="Ask about readiness, weather or your plan — or request a change…"
          required
          maxLength={2000}
          rows={2}
        />
        <button className="btn btn-primary" type="submit">
          <IconSpark size={15} /> Send
        </button>
      </div>
      <div className="chat-suggestions" aria-label="Suggested questions">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="chip-btn" onClick={() => fill(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="tiny faint mt-8">
        Change commands like “move 12 to 2026-12-24”, “ease 12” or “lock 12” prepare a proposal that
        you approve. Free-form thinking works best with an AI provider connected.
      </div>
    </form>
  );
}
