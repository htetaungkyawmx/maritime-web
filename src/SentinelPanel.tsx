import { useState, type FormEvent } from 'react';
import { api, type Scene } from './api';
import { message, utc } from './format';

/** Areas at most 20 km across, the largest the server cuts out. Skagen has free AIS from the Danish authority. */
const AREAS: Record<string, { name: string; bbox: number[] }> = {
  singapore: { name: 'Singapore Strait, off Changi', bbox: [104.0, 1.18, 104.17, 1.33] },
  klang: { name: 'Port Klang anchorage, Malaysia', bbox: [101.2, 2.88, 101.37, 3.05] },
  skagen: { name: 'Skagen, Denmark (real AIS available)', bbox: [10.5, 57.64, 10.82, 57.81] },
  custom: { name: 'Other area…', bbox: [] },
};

const SIDES = ['West (longitude)', 'South (latitude)', 'East (longitude)', 'North (latitude)'];

/** Finds real Sentinel-1 radar pictures of an area and brings one in to analyse. */
export function SentinelPanel({ onDone }: { onDone: (imageId: string) => void }) {
  const [area, setArea] = useState('singapore');
  const [custom, setCustom] = useState(['', '', '', '']);
  const [days, setDays] = useState(14);
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [working, setWorking] = useState<{ id: string; step: string } | null>(null);
  const [error, setError] = useState('');

  const bbox = area === 'custom' ? custom.map(Number) : AREAS[area].bbox;

  async function search(e: FormEvent) {
    e.preventDefault();
    setError('');
    setScenes(null);
    setSearching(true);
    try {
      setScenes(await api.scenes(bbox, days));
    } catch (err) {
      setError(message(err));
    } finally {
      setSearching(false);
    }
  }

  async function bringIn(scene: Scene) {
    setError('');
    try {
      setWorking({ id: scene.id, step: 'Downloading…' });
      const image = await api.importScene(scene.id, bbox);
      setWorking({ id: scene.id, step: 'Finding ships…' });
      await api.finished(await api.analyse(image.id));
      onDone(image.id);
    } catch (err) {
      setError(message(err));
    } finally {
      setWorking(null);
    }
  }

  return (
    <form className="stack sentinel" onSubmit={search}>
      <h3>Real radar pictures</h3>
      <p className="hint">
        Sentinel-1 radar sees ships through cloud, day and night, at 10 m per pixel. Each place is pictured every few days.
        Pictures arrive about a day after they are taken.
      </p>
      <label>
        Area
        <select value={area} onChange={(e) => { setArea(e.target.value); setScenes(null); }}>
          {Object.entries(AREAS).map(([key, a]) => <option key={key} value={key}>{a.name}</option>)}
        </select>
      </label>
      {area === 'custom' && (
        <div className="grid2">
          {SIDES.map((side, i) => (
            <label key={side}>
              {side}
              <input type="number" step="any" required value={custom[i]}
                onChange={(e) => setCustom(custom.map((v, j) => (j === i ? e.target.value : v)))} />
            </label>
          ))}
          <p className="hint">At most 20 km across.</p>
        </div>
      )}
      <label>
        Taken in the last
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
          <option value={30}>30 days</option>
          <option value={60}>60 days</option>
        </select>
      </label>
      <button disabled={searching || !!working}>{searching ? 'Searching…' : 'Find pictures'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {scenes && scenes.length === 0 && <p className="hint" role="status">No pictures of this area in that time. Try a longer time.</p>}
      {scenes && scenes.length > 0 && (
        <>
          <ul className="list scenes">
            {scenes.map((s) => (
              <li key={s.id} className="card">
                <span className="open">
                  <strong>{utc(s.capturedAt)}</strong>
                  <span className="muted">
                    {s.satellite} · {s.orbit ?? 'unknown'} orbit{s.relativeOrbit != null && ` ${s.relativeOrbit}`} · covers {s.coverPct}% of the area
                  </span>
                </span>
                {s.importedImageId ? (
                  <button type="button" onClick={() => onDone(s.importedImageId!)}>Show</button>
                ) : (
                  <button type="button" disabled={!!working} onClick={() => bringIn(s)}>
                    {working?.id === s.id ? working.step : 'Analyse'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="hint">{scenes[0].credit}.</p>
        </>
      )}
    </form>
  );
}
