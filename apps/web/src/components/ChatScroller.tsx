'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Scrolls the conversation to the newest message on mount and after updates. */
export function ChatScroller({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [children]);

  return (
    <div ref={ref} className="chat-box">
      {children}
    </div>
  );
}
