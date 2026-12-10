import { useState, type FormEvent, type MouseEvent } from 'react';
import { api, type Detection, type Drift, type Spread } from './api';
import { area, message, percent, position, utc } from './format';
import { kind } from './kinds';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Direction from a to b, in degrees from north. */
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return ((Math.atan2(y, x) / rad) % 360 + 360) % 360;
}
export const compassPoint = (deg: number) => COMPASS[Math.round(deg / 45) % 8];

/** 1, 2 or 5 times a power of ten, at or above n. */
function niceMax(n: number) {
  if (n <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((m) => m * power).find((m) => m >= n)!;
}

const W = 360;
const H = 168;
const PAD = { left: 40, right: 34, top: 12, bottom: 24 };

/**
 * How the area to search grows hour by hour: the smallest areas holding half and 90% of the runs. Pointing at it shows
 * the numbers for that hour; a click moves the map to it.
 */
function AreaChart({ spread, hour, onHour }: { spread: Spread; hour: number; onHour: (hour: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const hours = spread.hours;
  const last = hours[hours.length - 1].hour;
  const top = niceMax(Math.max(...hours.map((h) => h.area90Km2)));
  const x = (h: number) => PAD.left + (h / last) * (W - PAD.left - PAD.right);
  const y = (a: number) => PAD.top + (1 - a / top) * (H - PAD.top - PAD.bottom);
  const path = (pick: (h: Spread['hours'][number]) => number) =>
    hours.map((h, i) => `${i ? 'L' : 'M'}${x(h.hour).toFixed(1)},${y(pick(h)).toFixed(1)}`).join('');
  const shown = hours.find((h) => h.hour === (hover ?? hour)) ?? hours[hours.length - 1];
  const end = hours[hours.length - 1];

  function hourAt(e: MouseEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last)));
  }

  return (
    <figure className="area-chart">
      <figcaption>
        <strong>Search area over time (km²)</strong>
        <span className="legend">
          <span><svg width="18" height="6" aria-hidden="true"><path d="M0 3h18" stroke="currentColor" strokeWidth="2" /></svg>50% of runs</span>
          <span><svg width="18" height="6" aria-hidden="true"><path d="M0 3h18" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" /></svg>90% of runs</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Search area grows to ${area(end.area50Km2)} for half the runs and ${area(end.area90Km2)} for 90% of them by hour ${last}`}>
        {[0, top / 2, top].map((v) => (
          <g key={v} className="grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end">{v === 0 ? '0' : area(v).replace(' km²', '')}</text>
          </g>
        ))}
        {[0, Math.round(last / 2), last].map((h) => (
          <text key={h} className="tick" x={x(h)} y={H - 6} textAnchor="middle">{h} h</text>
        ))}
        <path className="series" d={path((h) => h.area90Km2)} strokeDasharray="5 4" />
        <path className="series" d={path((h) => h.area50Km2)} />
        <text className="end-label" x={x(last) + 5} y={y(end.area90Km2) + 4}>90%</text>
        <text className="end-label" x={x(last) + 5} y={Math.max(y(end.area50Km2) + 4, y(end.area90Km2) + 16)}>50%</text>
        <line className="now" x1={x(shown.hour)} x2={x(shown.hour)} y1={PAD.top} y2={H - PAD.bottom} />
        <circle className="now-dot" cx={x(shown.hour)} cy={y(shown.area90Km2)} r="4" />
        <circle className="now-dot" cx={x(shown.hour)} cy={y(shown.area50Km2)} r="4" />
        <rect className="hit" x={PAD.left - 8} y={0} width={W - PAD.left - PAD.right + 16} height={H}
          onPointerMove={(e) => setHover(hourAt(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onHour(hourAt(e))} />
      </svg>
      <p className="readout" aria-live="polite">
        Hour {shown.hour}: half the runs within {area(shown.area50Km2)}, 90% within {area(shown.area90Km2)}
        {shown.ashoreShare > 0 && `, ${percent(shown.ashoreShare)} ashore`}
      </p>
    </figure>
  );
}

interface Props {
  detection: Detection | null;
  drift: Drift | null;
  hour: number;
  onHour: (hour: number) => void;
  onDrift: (drift: Drift) => void;
}

/** Where the open object drifts: positions at set hours, how the search area grows, and a new prediction. */
export function DriftPanel({ detection, drift, hour, onHour, onDrift }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!detection) {
    return (
      <section className="panel drift-panel">
        <h2 className="panel-title">Drift prediction</h2>
        <p className="muted">Pick a result to see where it drifts: a life raft, a person or an unknown object.</p>
      </section>
    );
  }

  const k = kind(detection.properties.label);
  const powered = detection.properties.label === 'vessel';

  async function predict(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const hours = Number(new FormData(e.currentTarget).get('hours'));
    setBusy(true);
    setError('');
    try {
      onDrift(await api.predictDrift(detection!.id, { hours }));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const rows = drift ? [...new Set([0, ...[6, 12, 24, 48, 72].filter((h) => h < drift.hours), drift.hours])] : [];
  return (
    <section className="panel drift-panel">
      <h2 className="panel-title">Drift prediction · {k.icon} {k.name}</h2>
      <div className="drift-body">
        <div className="stack">
          {drift ? (
            <table className="drift-table">
              <thead>
                <tr><th>When</th><th>Most likely at</th><th>90% area</th><th>Ashore</th></tr>
              </thead>
              <tbody>
                {rows.map((h) => {
                  const step = drift.path[h];
                  const zone = drift.spread?.hours[h];
                  return (
                    <tr key={h} aria-current={h === hour ? 'true' : undefined}>
                      <td><button className="link" onClick={() => onHour(h)}>{h === 0 ? 'Seen' : `After ${h} h`}</button><span className="muted"> {utc(step.time).slice(5, 16)}</span></td>
                      <td>{position(step.lat, step.lon)}</td>
                      <td>{zone ? area(zone.area90Km2) : `${step.radiusKm} km`}</td>
                      <td>{zone ? percent(zone.ashoreShare) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="muted">{powered ? 'Drift is for things without power; a vessel can steer. ' : ''}No prediction yet.</p>
          )}
          <form key={drift?.id ?? 'none'} className="predict-row" onSubmit={predict}>
            <label>Hours ahead<input name="hours" type="number" min="1" max="72" defaultValue={drift?.hours ?? 24} required /></label>
            <button className={drift ? undefined : 'primary'} disabled={busy}>{busy ? 'Working…' : drift ? 'Predict again' : 'Predict drift'}</button>
          </form>
          <p className="hint">Hourly wind and current from Open-Meteo.com (CC BY 4.0) along the route; 500 runs with the leeway for {/^[aeiou]/i.test(k.name) ? 'an' : 'a'} {k.name.toLowerCase()}.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        {drift?.spread && drift.spread.hours.length > 1 && <AreaChart spread={drift.spread} hour={Math.min(hour, drift.hours)} onHour={onHour} />}
      </div>
    </section>
  );
}
