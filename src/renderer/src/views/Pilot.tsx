import { useState } from 'react';
import { api, Button } from '../ui';

export function PilotView({ onError }: { onError: (m: string) => void }) {
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div className="pilot">
      <header className="page-head">
        <div>
          <h1>Pilot metrics</h1>
          <p className="muted">Exported locally as JSON. Nothing is shared outside this computer unless you send the file yourself.</p>
        </div>
        <Button kind="primary" icon="download" onClick={async () => { try { setSaved(await api.exportMetrics()); } catch (e) { onError((e as Error).message); } }}>Export metrics…</Button>
      </header>
      <ul className="metric-defs">
        <li><strong>Accepted deliveries</strong> out of assigned eligible tickets.</li>
        <li><strong>Median developer interventions</strong> per assigned ticket (decisions, review notes, manual acceptances, retries).</li>
        <li><strong>Elapsed time to the first review-ready revision.</strong></li>
        <li><strong>Tickets reopened within seven days</strong> of acceptance — recorded by the pilot lead; left empty until observed.</li>
        <li>Sample size, incomplete follow-up, and tickets that failed, stopped or exceeded budget are always reported.</li>
      </ul>
      {saved && <p className="small">Saved to <span className="mono">{saved}</span></p>}
    </div>
  );
}
