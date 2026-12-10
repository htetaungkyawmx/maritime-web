import { useEffect, useState } from 'react';
import { api, type Metrics } from './api';
import { message, percent, seconds, sensorWord } from './format';

export function MetricsPanel() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.metrics().then(setMetrics, (e) => setError(message(e)));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!metrics) return <p className="muted">Loading…</p>;
  const { processing, bySensor } = metrics;
  return (
    <div className="stack">
      <div className="grid2">
        <div className="box"><strong className="figure">{seconds(processing.averageMs)}</strong>average time per image</div>
        <div className="box"><strong className="figure">{seconds(processing.p95Ms)}</strong>95% finish within</div>
      </div>
      <h3>False alarms by sensor</h3>
      <p className="hint">Counted from what operators confirm or mark as false alarms.</p>
      <table>
        <thead><tr><th>Sensor</th><th>Found</th><th>Real</th><th>False</th><th>Rate</th></tr></thead>
        <tbody>
          {bySensor.map((s) => (
            <tr key={s.sensor}>
              <td>{sensorWord(s.sensor)}</td><td>{s.detections}</td><td>{s.confirmed}</td><td>{s.rejected}</td>
              <td>{s.falseAlarmRate === null ? '–' : percent(s.falseAlarmRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
