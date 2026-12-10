import { useEffect, useState } from 'react';
import { api, type Report } from './api';
import { message, percent, position, pretty, utc, sensorWord } from './format';
import { CloseUpFigure } from './CloseUp';

export function ReportPage({ imageId }: { imageId: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.report(imageId).then(setReport, (e) => setError(message(e)));
  }, [imageId]);

  if (error) return <p className="center error" role="alert">{error}</p>;
  if (!report) return <p className="center">Loading…</p>;
  const { image } = report;
  // The server lists predictions newest first, so the first match is the latest.
  const latestDrift = (id: string) => report.drift.find((d) => d.detectionId === id);

  return (
    <article className="report">
      <nav className="no-print">
        <a href="#">← Dashboard</a>
        <button className="primary" onClick={() => window.print()}>Print or save as PDF</button>
      </nav>
      <h1>Maritime incident report</h1>
      <p className="muted">Generated {utc(report.generatedAt)}</p>
      {report.containsMockData && <p className="warning">Contains simulated detections. Do not use for a real rescue.</p>}

      <h2>Image</h2>
      <p>
        {image.filename} · {sensorWord(image.sensor)}{image.provider && ` · ${image.provider}`} · captured {utc(image.capturedAt)}<br />
        {position(image.bbox[1], image.bbox[0])} to {position(image.bbox[3], image.bbox[2])}
      </p>

      <h2>Detections ({report.detections.features.length})</h2>
      {report.detections.features.map((d) => {
        const p = d.properties;
        const drift = latestDrift(d.id);
        const end = drift?.path.at(-1);
        return (
          <section key={d.id} className="with-closeup">
            <CloseUpFigure id={d.id} label={p.label} size={320} caption={false} />
            <h3>{pretty(p.label)} · {percent(p.confidence)}</h3>
            <p>
              {position(d.geometry.coordinates[1], d.geometry.coordinates[0])} · {pretty(p.status.toLowerCase())}
              {p.reviewedBy && ` by ${p.reviewedBy}`}{p.reviewNote && ` (${p.reviewNote})`}<br />
              {p.explanation.summary}
            </p>
            {drift && end && (
              <p>
                <strong>Drift:</strong> {drift.explanation.summary}. By {utc(end.time)}: {position(end.lat, end.lon)},
                within {end.radiusKm} km ({percent(end.confidence)} confidence).
                <br />
                Wind and current: {drift.conditionsSource}.
              </p>
            )}
          </section>
        );
      })}

      <h2>Alerts ({report.alerts.length})</h2>
      <ul>
        {report.alerts.map((a) => (
          <li key={a.id}>
            {a.severity}: {a.message}, {utc(a.createdAt)}.{' '}
            {a.acknowledgedBy && a.acknowledgedAt ? `Acknowledged by ${a.acknowledgedBy}, ${utc(a.acknowledgedAt)}.` : 'Not acknowledged.'}
          </li>
        ))}
      </ul>
    </article>
  );
}
