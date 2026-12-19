import { all } from '@/lib/db';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface AuditRow {
  id: number;
  ts: string;
  actor: string;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details_json: string | null;
}

function actionClass(action: string): string {
  if (/publish|applied|approved|completed|connected|saved/.test(action)) return 'green';
  if (/failed|error|deleted|disconnected|rejected/.test(action)) return 'red';
  if (/weather|generated|override/.test(action)) return 'amber';
  if (/chat|ai\./.test(action)) return 'violet';
  return '';
}

function prettyDetails(json: string | null): string {
  if (!json) return '';
  try {
    const obj = JSON.parse(json) as Record<string, unknown>;
    return Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  } catch {
    return json;
  }
}

export default async function AuditPage() {
  const rows = all<AuditRow>('SELECT * FROM audit_log ORDER BY id DESC LIMIT 150');
  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">Transparency</div>
          <h1 className="page-title">Audit log</h1>
          <p className="page-sub">A receipt for every decision, override and write. Weather, readiness, chat and manual approvals all leave a trail — so you can always see what changed and why.</p>
        </div>
        <div className="top-actions"><span className="badge">{rows.length} latest entries</span></div>
      </div>
      <section className="card card-pad">
        {rows.length === 0 ? <div className="empty">No audit entries yet.</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>Time</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tiny muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.ts.slice(0, 10), { day: 'numeric', month: 'short' })} {new Date(r.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                    <td><span className={`badge ${actionClass(r.action)}`}>{r.action}</span></td>
                    <td className="tiny mono muted">{r.entity ?? '—'}{r.entity_id ? `#${r.entity_id}` : ''}</td>
                    <td className="tiny muted" style={{ maxWidth: 620, wordBreak: 'break-word' }}>{prettyDetails(r.details_json)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
