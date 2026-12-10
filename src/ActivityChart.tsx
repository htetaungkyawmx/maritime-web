import { useState, type MouseEvent } from 'react';
import type { VesselHistory } from './api';
import { kind } from './kinds';

const W = 760;
const PAD = { left: 44, right: 16, top: 14, bottom: 30 };
/** Height of the speed plot, and of each row below it */
const PLOT = 190;
const LANE = 30;
/** Reports further apart than this are not joined: the line breaks where AIS went quiet. */
const BREAK_MS = 30 * 60 * 1000;

/** 1, 2 or 5 times a power of ten, at or above n. */
function niceMax(n: number) {
  if (n <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((m) => m * power).find((m) => m >= n)!;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
function when(t: number, withDay: boolean) {
  const d = new Date(t);
  const time = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  return withDay ? `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${time}` : time;
}

/**
 * A ship's speed over its AIS track; below it on the same time axis, one row per kind of finding and one for the
 * satellite pictures that saw it or did not. Pointing at it shows the hour.
 */
export function ActivityChart({ history }: { history: VesselHistory }) {
  const [hover, setHover] = useState<number | null>(null);
  const t0 = Date.parse(history.first);
  const t1 = Math.max(Date.parse(history.last), t0 + 60_000);
  const manyDays = t1 - t0 > 36 * 3600_000;
  const points = history.track.filter((p) => p.sogKn !== null).map((p) => ({ t: Date.parse(p.at), kn: p.sogKn! }));
  const top = niceMax(Math.max(1, ...points.map((p) => p.kn)));
  const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (kn: number) => PAD.top + (1 - kn / top) * PLOT;
  const bottom = PAD.top + PLOT;

  let path = '';
  points.forEach((p, i) => {
    const join = i > 0 && p.t - points[i - 1].t <= BREAK_MS;
    path += `${join ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.kn).toFixed(1)}`;
  });

  // Port calls get a row of their own beside the findings: what it did, not a finding.
  const events = [
    ...history.events.map((e) => ({ id: e.id, kind: e.kind, a: Date.parse(e.startedAt), b: Date.parse(e.endedAt) })),
    ...(history.portCalls ?? []).map((c, i) => ({ id: `port-${i}`, kind: 'PORT_CALL', a: Date.parse(c.arrived), b: Date.parse(c.left) })),
  ];
  const kinds = [...new Set(events.map((e) => e.kind))];
  const seen = history.sightings.some((s) => s.status === 'SEEN');
  const missing = history.sightings.some((s) => s.status === 'NOT_SEEN');
  // One row per kind of finding, then one for the pictures: periods side by side never hide each other.
  const rows = [...kinds.map((k) => ({ key: k, name: kind(k).name })), ...(history.sightings.length ? [{ key: 'PICTURES', name: 'Satellite pictures' }] : [])];
  const rowTop = (i: number) => bottom + 14 + i * LANE;
  const H = rowTop(rows.length) + PAD.bottom;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * (t1 - t0));

  function pick(e: MouseEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - box.left) / box.width) * (t1 - t0);
    setHover(Math.max(t0, Math.min(t1, t)));
  }
  const near = hover === null || points.length === 0 ? null
    : points.reduce((best, p) => (Math.abs(p.t - hover) < Math.abs(best.t - hover) ? p : best), points[0]);
  const active = hover === null ? [] : events.filter((e) => e.a <= hover && hover <= Math.max(e.b, e.a + 1));

  return (
    <figure className="activity-chart">
      <figcaption>
        <strong>Speed over ground (knots), with what it did</strong>
        <span className="legend">
          <span><svg width="18" height="6" aria-hidden="true"><path d="M0 3h18" stroke="currentColor" strokeWidth="2" /></svg>Speed</span>
          {seen && <span><span className="tri seen" aria-hidden="true">▲</span>Satellite saw it</span>}
          {missing && <span><span className="tri missing" aria-hidden="true">▲</span>Satellite saw no ship</span>}
        </span>
      </figcaption>
      <div className="chart-box">
        <svg viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Speed of ${history.name ?? `MMSI ${history.mmsi}`} from ${when(t0, true)} to ${when(t1, true)} UTC, up to ${Math.max(0, ...points.map((p) => p.kn)).toFixed(1)} knots, with ${history.events.length} findings`}>
          {rows.map((r, i) => (
            <g key={r.key}>
              <line className="lane" x1={PAD.left} x2={W - PAD.right} y1={rowTop(i) + 21} y2={rowTop(i) + 21} />
              <text className="lane-name" x={PAD.left} y={rowTop(i) + 9}>{r.name}</text>
            </g>
          ))}
          {events.map((e) => (
            <rect key={e.id} className="bar" x={x(e.a)} y={rowTop(kinds.indexOf(e.kind)) + 14} rx="3"
              width={Math.max(4, x(e.b) - x(e.a))} height="10" fill={kind(e.kind).color} />
          ))}
          {[0, top / 2, top].map((v) => (
            <g key={v} className="grid">
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
              <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end">{v}</text>
            </g>
          ))}
          {ticks.map((t, i) => (
            <text key={t} className="tick" x={x(t)} y={H - 10} textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}>
              {when(t, manyDays || i === 0)}
            </text>
          ))}
          <path className="series" d={path} />
          {history.sightings.map((s) => (
            <text key={s.imageId} className={`tri ${s.status === 'SEEN' ? 'seen' : 'missing'}`} x={x(Date.parse(s.capturedAt))}
              y={rowTop(kinds.length) + 25} textAnchor="middle">▲</text>
          ))}
          {near && (
            <>
              <line className="now" x1={x(near.t)} x2={x(near.t)} y1={PAD.top} y2={rowTop(rows.length)} />
              <circle className="now-dot" cx={x(near.t)} cy={y(near.kn)} r="4" />
            </>
          )}
          <rect className="hit" x={PAD.left} y={0} width={W - PAD.left - PAD.right} height={H} onMouseMove={pick} onMouseLeave={() => setHover(null)} />
        </svg>
        {near && (
          <div className="chart-tip" style={{ left: `${(x(near.t) / W) * 100}%`, top: `${(y(near.kn) / H) * 100}%` }}>
            <strong>{when(near.t, true)} UTC</strong>
            <span>{near.kn.toFixed(1)} knots</span>
            {active.map((e) => <span key={e.id}>{kind(e.kind).icon} {kind(e.kind).name}</span>)}
          </div>
        )}
      </div>
      {points.length === 0 && <p className="muted">This ship's AIS reports give no speed.</p>}
      <p className="hint">Times in UTC. The line breaks where AIS reports are more than 30 minutes apart.</p>
    </figure>
  );
}
