import { useEffect, useState } from 'react';
import { api, type VesselHistory } from './api';
import { BriefingText } from './Challenge2';
import { CloseUpFigure } from './CloseUp';
import { message, percent, position, utc, sensorWord } from './format';
import { kind } from './kinds';

const LEVEL = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low', NONE: 'None' } as const;

/** One ship's past as a report to print or save as PDF: the summary, the score and its reasons, and the evidence. */
export function VesselReport({ mmsi }: { mmsi: number }) {
  const [h, setH] = useState<VesselHistory | null>(null);
  const [error, setError] = useState('');
  const [made] = useState(() => new Date().toISOString());
  useEffect(() => {
    api.vesselHistory(mmsi).then(setH, (e) => setError(message(e)));
  }, [mmsi]);

  if (error) return <p className="center error" role="alert">{error}</p>;
  if (!h) return <p className="center">Loading…</p>;
  return (
    <article className="report">
      <nav className="no-print">
        <a href={`#/challenge-2/${mmsi}`}>← Challenge 2</a>
        <button className="primary" onClick={() => window.print()}>Print or save as PDF</button>
      </nav>
      <h1>Vessel intelligence report</h1>
      <p className="muted">Generated {utc(made)} by AIOceanEye from AIS reports and satellite pictures</p>

      <h2>{h.name ?? 'Unnamed ship'}</h2>
      <p>
        MMSI {h.mmsi}{h.kind && ` · ${h.kind}`}<br />
        {h.reports.toLocaleString()} AIS reports from {utc(h.first)} to {utc(h.last)}
      </p>

      <h2>Summary</h2>
      <BriefingText text={h.summary} />

      <h2>Risk score: {h.risk.score.toFixed(2)} ({LEVEL[h.risk.level].toLowerCase()})</h2>
      <p className="muted">
        Each kind of finding adds its weight × how sure it is; only the strongest finding of each kind counts, and the
        kinds combine as independent signs: 1 − (1 − a)(1 − b)… High from 0.70, medium from 0.40. A reason to look, not
        proof.
      </p>
      {h.risk.parts.length > 0 && (
        <table>
          <thead><tr><th>Finding</th><th>Sure</th><th>Weight</th><th>Adds</th><th>Why it weighs this much</th></tr></thead>
          <tbody>
            {h.risk.parts.map((p) => (
              <tr key={p.eventId}>
                <td>{kind(p.kind).name}</td><td>{percent(p.confidence)}</td><td>{p.weight.toFixed(1)}</td><td>{p.score.toFixed(2)}</td>
                <td>{p.why.split(': ').slice(1).join(': ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Findings ({h.events.length})</h2>
      {h.events.length === 0 && <p>Nothing in the AIS track is worth a second look.</p>}
      {h.events.map((e) => (
        <section key={e.id} className="report-item">
          <h3>{kind(e.kind).name} · {percent(e.confidence)} sure{h.alerted.includes(e.id) && ' · alert raised'}</h3>
          <p>{e.explanation.summary}</p>
          <p className="muted">{utc(e.startedAt)} to {utc(e.endedAt)} · {position(e.lat, e.lon)}</p>
          <ul>{e.explanation.factors.map((f) => <li key={f.name}>{f.name}: {f.value}</li>)}</ul>
        </section>
      ))}

      <h2>Satellite evidence ({h.sightings.length})</h2>
      {h.sightings.length === 0 && <p>No satellite picture loaded was taken while the ship was in view.</p>}
      {h.sightings.map((s) => (
        <section key={s.imageId} className="report-item">
          <h3>{s.status === 'SEEN' ? 'Saw the ship' : 'Saw no ship'} · {s.satellite} · {sensorWord(s.sensor)} · {utc(s.capturedAt)}</h3>
          <p>{s.note}</p>
          {s.detectionId && <CloseUpFigure id={s.detectionId} label="vessel" size={320} caption={false} />}
        </section>
      ))}

      <h2>Activity</h2>
      <ol className="timeline">
        {h.timeline.map((t, i) => <li key={i}><span className="muted">{utc(t.at)}</span> {t.text}</li>)}
      </ol>
    </article>
  );
}
