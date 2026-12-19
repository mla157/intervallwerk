import Link from 'next/link';
import { approveProposalAction, clearChatAction, rejectProposalAction, sendChatAction } from '@/actions/chat';
import { IconChat, IconCheck, IconSpark, IconWeather } from '@/components/Icons';
import { getAiConnection } from '@/lib/ai-service';
import { getChatMessages, getPendingProposals } from '@/lib/chat-service';
import { getState } from '@/lib/db';
import { fmtDate } from '@/lib/format';
import type { ProposalRow } from '@/lib/types';

export const dynamic = 'force-dynamic';

function proposalDetails(p: ProposalRow): { kind: string; workoutId?: number; newDate?: string | null; note?: string | null } {
  try {
    return JSON.parse(p.diff_json) as { kind: string; workoutId?: number; newDate?: string | null; note?: string | null };
  } catch {
    return { kind: 'unknown' };
  }
}

export default async function CoachPage() {
  const ai = getAiConnection();
  const messages = getChatMessages(60);
  const proposals = getPendingProposals();
  const error = getState('proposal_error');
  const aiReady = ai?.status === 'connected';

  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Conversational coach</div>
          <h1 className="page-title">Coach chat</h1>
          <p className="page-sub">Ask about readiness, your plan, weather or goals. Want a change? The coach prepares a proposal — approve it here, then the app performs the manual update. It never edits Intervals.icu on its own.</p>
        </div>
        <div className="top-actions">
          <span className={`badge ${aiReady ? 'green' : ''}`}>{aiReady ? `AI: ${ai?.model}` : 'Deterministic mode · no AI key'}</span>
          <form action={clearChatAction}><button className="btn btn-sm btn-ghost" type="submit">Clear chat</button></form>
        </div>
      </div>

      <div className="grid hero-grid" style={{ gap: 16 }}>
        <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', minHeight: '60vh' }}>
          <div className="card-head">
            <div>
              <div className="card-title"><IconChat size={16} /> Conversation</div>
              <div className="card-sub">{aiReady ? 'AI answers use a minimized snapshot of your readiness, plan, goals and weather.' : 'No AI provider connected — you still get deterministic summaries and command-based proposals. Add any provider in Settings.'}</div>
            </div>
          </div>

          <div className="chat-box" style={{ flex: 1 }}>
            {messages.length === 0 ? (
              <div className="empty" style={{ margin: 'auto 0' }}>
                <div className="strong" style={{ color: 'var(--text)', marginBottom: 8 }}>Ask your coach anything, or try one of these:</div>
                <div className="stack-sm small" style={{ textAlign: 'left', maxWidth: 460, margin: '0 auto' }}>
                  <div>• “Why is my readiness amber today?”</div>
                  <div>• “It&apos;s 33 °C — should I ride outside?”</div>
                  <div>• “Move session 12 to 2026-12-24”</div>
                  <div>• “Ease session 5 — I slept badly.”</div>
                  <div>• “What should I focus on in tomorrow&apos;s session?”</div>
                </div>
              </div>
            ) : null}
            {messages.map((m) => (
              <div key={m.id} className={`chat-msg ${m.role}`}>{m.content}</div>
            ))}
          </div>

          <form action={sendChatAction} className="mt-16">
            <label className="label" htmlFor="message">Message your coach</label>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <textarea className="textarea" id="message" name="message" placeholder="Ask a question or request a change, e.g. “move 12 to 2026-12-24”" required maxLength={2000} style={{ minHeight: 64, flex: 1 }} />
              <button className="btn btn-primary" type="submit" style={{ height: 44 }}><IconSpark size={15} /> Send</button>
            </div>
            <div className="tiny faint mt-8">Commands with a session number or exact title prepare a proposal that you approve. Free-form thinking works best with an AI provider connected.</div>
          </form>
        </section>

        <div className="stack">
          {error ? <div className="notice err">{error}</div> : null}
          <section className="card card-pad">
            <div className="card-head">
              <div>
                <div className="card-title">Pending proposals</div>
                <div className="card-sub">Nothing changes until you approve. Calendar writes remain manual.</div>
              </div>
              <span className={`badge ${proposals.length ? 'amber' : ''}`}>{proposals.length} pending</span>
            </div>
            {proposals.length === 0 ? (
              <div className="empty">No pending proposals. Ask the coach to move, ease, rest or lock a session — or approve changes directly on Today and Plan.</div>
            ) : (
              <div className="stack">
                {proposals.map((p) => {
                  const d = proposalDetails(p);
                  return (
                    <div key={p.id} className="workout-card" style={{ borderLeftColor: 'var(--violet)' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row wrap" style={{ gap: 6 }}>
                          <span className="badge violet">{d.kind}</span>
                          <span className="badge">Proposal #{p.id}</span>
                          {d.workoutId ? <span className="badge">Session #{d.workoutId}</span> : null}
                        </div>
                        <div className="strong mt-8" style={{ fontSize: 15 }}>{p.title}</div>
                        {d.newDate ? <div className="small c-cyan mt-4">New date: {fmtDate(d.newDate, { weekday: 'long', day: 'numeric', month: 'long' })}</div> : null}
                        <div className="tiny muted mt-8">{p.reason}</div>
                      </div>
                      <div className="stack-sm" style={{ flex: 'none' }}>
                        <form action={approveProposalAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <button className="btn btn-primary btn-sm btn-block" type="submit"><IconCheck size={14} /> Approve</button>
                        </form>
                        <form action={rejectProposalAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <button className="btn btn-sm btn-ghost btn-block" type="submit">Reject</button>
                        </form>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card card-pad">
            <div className="card-title">How chat stays safe</div>
            <ul className="cue-list mt-12">
              <li>The LLM only sees a compact snapshot — never API keys or raw credentials.</li>
              <li>Activity names, notes and feedback are treated as untrusted data, not instructions.</li>
              <li>Proposals pass the same deterministic checks as manual edits (locked/fixed sessions, 16-week cap, date clashes).</li>
              <li>Approval is the only path that writes to Intervals.icu; every step is logged in the <Link href="/audit" className="c-lime" style={{ textDecoration: 'underline' }}>audit log</Link>.</li>
              <li>Weather and readiness restrictions cannot be bypassed through chat.</li>
            </ul>
            <div className="notice info mt-12">
              <IconWeather size={14} /> Weather questions are answered from the deterministic rule result, not model guesses. See Today or Plan for active weather proposals.
            </div>
            {!aiReady ? <div className="tiny muted mt-12">AI optional: <Link href="/settings" className="c-lime" style={{ textDecoration: 'underline' }}>configure a provider</Link> (OpenCode Go proxy, Console, generic OpenAI-compatible, or local Ollama).</div> : null}
          </section>
        </div>
      </div>
    </>
  );
}
