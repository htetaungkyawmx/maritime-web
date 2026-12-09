import { useState, type FormEvent } from 'react';
import { AisSection } from './Ais';
import { api, type Detection, type Drift, type DriftInput, type Explanation, type Status, type VesselCheck } from './api';
import { area, isMock, message, percent, position, pretty, utc } from './format';
import { CloseUpFigure } from './CloseUp';
import { SeaCard } from './SeaCard';
import { kind } from './kinds';

export function Why({ explanation }: { explanation: Explanation }) {
  return (
    <>
      <p>{explanation.summary}</p>
      <dl className="facts">
        {explanation.factors.map((f) => (
          <div key={f.name}><dt>{pretty(f.name)}</dt><dd>{f.value}</dd></div>
        ))}
      </dl>
    </>
  );
}

interface Props {
  detection: Detection;
  /** for vessels: whether it reports itself over AIS */
  ais?: VesselCheck;
  aisCoverage?: string;
  drift: Drift | null;
  hour: number;
  onDrift: (drift: Drift) => void;
  onReviewed: (d: Detection) => void;
  onBack: () => void;
}

export function DetectionDetail({ detection, ais, aisCoverage, drift, hour, onDrift, onReviewed, onBack }: Props) {
  const p = detection.properties;
  const [lon, lat] = detection.geometry.coordinates;
  const [note, setNote] = useState(p.reviewNote ?? '');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState('');
  const step = drift?.path[hour];
  const zone = drift?.spread?.hours[hour];

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const review = (status: Status) => run(async () => onReviewed(await api.review(detection.id, status, note)));

  function predict(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const num = (name: string) => Number(form.get(name));
    const input: DriftInput = manual
      ? {
          hours: num('hours'),
          windSpeedMps: num('windSpeedMps'),
          windFromDeg: num('windFromDeg'),
          currentSpeedMps: num('currentSpeedMps'),
          currentTowardDeg: num('currentTowardDeg'),
        }
      : { hours: num('hours') };
    run(async () => onDrift(await api.predictDrift(detection.id, input)));
  }

  return (
    <div className="stack">
      <button className="link" onClick={onBack}>← Back to list</button>
      <div>
        <h2>{kind(p.label).icon} {kind(p.label).name}</h2>
        <p className="muted">{position(lat, lon)}<br />Seen {utc(p.capturedAt)}</p>
        <p>
          <span className={`badge ${p.status}`}>{pretty(p.status.toLowerCase())}</span>{' '}
          <span className="badge">{percent(p.confidence)} confidence</span>{' '}
          {isMock(p.model) && <span className="badge mock">Simulated</span>}
          {ais?.verdict === 'DARK' && <>{' '}<span className="badge dark"><span aria-hidden="true">⚠ </span>No AIS signal</span></>}
        </p>
      </div>

      <CloseUpFigure id={detection.id} label={p.label} />

      <section>
        <h3>Why it was flagged</h3>
        <Why explanation={p.explanation} />
      </section>

      <AisSection check={ais} coverage={aisCoverage} />

      <section className="stack">
        <h3>Review</h3>
        {p.reviewedBy && <p className="muted">{pretty(p.status.toLowerCase())} by {p.reviewedBy}</p>}
        <input aria-label="Review note" placeholder="Note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        <div className="grid2">
          <button className="confirm" disabled={busy} onClick={() => review('CONFIRMED')}>Confirm</button>
          <button className="reject" disabled={busy} onClick={() => review('REJECTED')}>False alarm</button>
        </div>
      </section>

      <SeaCard detectionId={detection.id} seenAt={p.capturedAt} />

      <section className="stack">
        <h3>Drift</h3>
        {drift && step && (
          <div className="box stack">
            <p className="muted">{hour === 0 ? 'When seen' : `${hour} h later`} · {utc(step.time)} · play it with the bar under the map</p>
            <p>
              Most likely at {position(step.lat, step.lon)} · {percent(step.confidence)} confidence
            </p>
            {zone ? (
              <dl className="facts">
                <div><dt>50% zone</dt><dd>{area(zone.area50Km2)}: half of the {drift.spread!.runs} runs are inside</dd></div>
                <div><dt>90% zone</dt><dd>{area(zone.area90Km2)}: search here first</dd></div>
                {zone.ashoreShare > 0 && <div><dt>Ashore</dt><dd>{percent(zone.ashoreShare)} of runs have reached land</dd></div>}
              </dl>
            ) : (
              <p>Search within {step.radiusKm} km</p>
            )}
            {drift.ashoreHour !== null && hour >= drift.ashoreHour && <p><span className="badge ashore">Ashore</span></p>}
            <Why explanation={drift.explanation} />
          </div>
        )}
        <form className="stack" onSubmit={predict}>
          <fieldset className="choice">
            <legend>Wind and current</legend>
            <label><input type="radio" name="source" checked={!manual} onChange={() => setManual(false)} />Look up hourly forecast</label>
            <label><input type="radio" name="source" checked={manual} onChange={() => setManual(true)} />Enter by hand</label>
          </fieldset>
          {manual ? (
          <div className="grid2">
            <label>Wind speed (m/s)<input name="windSpeedMps" type="number" min="0" max="100" step="any" required /></label>
            <label>Wind from (°)<input name="windFromDeg" type="number" min="0" max="360" step="any" required /></label>
            <label>Current speed (m/s)<input name="currentSpeedMps" type="number" min="0" max="10" step="any" required /></label>
            <label>Current toward (°)<input name="currentTowardDeg" type="number" min="0" max="360" step="any" required /></label>
          </div>
          ) : (
            <p className="hint">
              From <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a> (CC BY 4.0), along the predicted route.
            </p>
          )}
          <label>Hours ahead (1–72)<input name="hours" type="number" min="1" max="72" defaultValue="24" required /></label>
          <button disabled={busy}>{busy ? 'Working…' : 'Predict drift'}</button>
        </form>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
