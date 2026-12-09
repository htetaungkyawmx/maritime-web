import { useEffect, useState, type ReactNode } from 'react';
import { api, type SeaState } from './api';
import { message } from './format';

const KNOTS_PER_MPS = 1.943844;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Upper wind speed of each Beaufort force, in m/s. */
const BEAUFORT = [0.5, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
/** Douglas sea scale: highest wave height of each state, in m. */
const DOUGLAS: [number, string][] = [[0.1, 'calm'], [0.5, 'smooth'], [1.25, 'slight'], [2.5, 'moderate'], [4, 'rough'],
  [6, 'very rough'], [9, 'high'], [14, 'very high'], [Infinity, 'phenomenal']];

const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const knots = (mps: number) => `${(mps * KNOTS_PER_MPS).toFixed(mps * KNOTS_PER_MPS < 10 ? 1 : 0)} kn`;
const force = (mps: number) => BEAUFORT.findIndex((top) => mps < top) === -1 ? 12 : BEAUFORT.findIndex((top) => mps < top);
const seaWord = (m: number) => DOUGLAS.find(([top]) => m <= top)![1];
const hourOf = (iso: string) => iso.slice(11, 16) + ' UTC';

/** Points where the wind, waves or water go. */
function Arrow({ toward }: { toward: number }) {
  return (
    <svg className="arrow" viewBox="0 0 12 12" style={{ transform: `rotate(${toward}deg)` }} aria-hidden="true">
      <path d="M6 1 9.5 6.5H7.2V11H4.8V6.5H2.5z" />
    </svg>
  );
}

type Row = [string, (s: SeaState) => ReactNode];

const ROWS: Row[] = [
  ['Wind', (s) => s.windSpeedMps === null ? null : (
    <span title={`${s.windSpeedMps} m/s${s.windFromDeg === null ? '' : ` from ${compass(s.windFromDeg)}`}`}>
      {s.windFromDeg !== null && <Arrow toward={s.windFromDeg + 180} />}{knots(s.windSpeedMps)} · force {force(s.windSpeedMps)}
    </span>
  )],
  ['Gusts', (s) => s.windGustMps === null ? null : <span title={`${s.windGustMps} m/s`}>{knots(s.windGustMps)}</span>],
  ['Waves', (s) => s.waveHeightM === null ? null : (
    <span title={[s.wavePeriodS !== null && `every ${s.wavePeriodS.toFixed(1)} s`, s.waveFromDeg !== null && `from ${compass(s.waveFromDeg)}`].filter(Boolean).join(', ')}>
      {s.waveFromDeg !== null && <Arrow toward={s.waveFromDeg + 180} />}{s.waveHeightM < 0.1 ? 'under 0.1' : s.waveHeightM.toFixed(1)} m · {seaWord(s.waveHeightM)}
    </span>
  )],
  ['Current', (s) => s.currentSpeedMps === null ? null : (
    <span title={`${s.currentSpeedMps} m/s${s.currentTowardDeg === null ? '' : ` toward ${compass(s.currentTowardDeg)}`}`}>
      {s.currentTowardDeg !== null && <Arrow toward={s.currentTowardDeg} />}{knots(s.currentSpeedMps)}
    </span>
  )],
  ['Water', (s) => s.waterTempC === null ? null : `${s.waterTempC.toFixed(1)} °C`],
  ['Air', (s) => s.airTempC === null ? null : `${s.airTempC.toFixed(1)} °C`],
  ['Visibility', (s) => s.visibilityM === null ? null : `${(s.visibilityM / 1000).toFixed(s.visibilityM < 10_000 ? 1 : 0)} km`],
];

type Answer = { state: SeaState } | { error: string } | null;

function useSea(id: string, at: string | undefined, wanted: boolean): Answer {
  const [answer, setAnswer] = useState<Answer>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.sea(id, at).then(
      (state) => live && setAnswer({ state }),
      (e) => live && setAnswer({ error: message(e) }),
    );
    return () => {
      live = false;
    };
  }, [id, at, wanted]);
  return answer;
}

/**
 * Wind, waves, current and temperatures where the object was seen: when it was seen and, if that was a while ago,
 * now. Helps judge the drift and what a rescue boat will meet.
 */
export function SeaCard({ detectionId, seenAt }: { detectionId: string; seenAt: string }) {
  const showNow = Date.now() - Date.parse(seenAt) > 90 * 60_000;
  const seen = useSea(detectionId, undefined, true);
  const now = useSea(detectionId, 'now', showNow);
  const columns = ([['When seen', seen], ['Now', now]] as const).filter((_, i) => i === 0 || showNow);
  const states = columns.flatMap(([, a]) => (a && 'state' in a ? [a.state] : []));
  const errors = [...new Set(columns.flatMap(([, a]) => (a && 'error' in a ? [a.error] : [])))];

  return (
    <section className="stack">
      <h3>Sea at this spot</h3>
      {states.length === 0 && errors.length === 0 && <p className="muted">Looking it up…</p>}
      {states.length > 0 && (
        <table className="sea">
          <thead>
            <tr>
              <th />
              {columns.map(([name, a]) => (
                <th key={name} scope="col">{name}{a && 'state' in a && <span className="muted"> · {hourOf(a.state.hour)}</span>}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.filter(([, show]) => states.some((s) => show(s) !== null)).map(([name, show]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {columns.map(([col, a]) => <td key={col}>{a && 'state' in a ? (show(a.state) ?? '–') : '…'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {errors.map((e) => <p key={e} className="hint">No sea data: {e}</p>)}
      {states.length > 0 && (
        <p className="hint">Arrows point where the wind, waves and water go; force is on the Beaufort scale. Source: {states[0].source}.</p>
      )}
    </section>
  );
}
