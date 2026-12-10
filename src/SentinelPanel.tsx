import { useState, type FormEvent } from 'react';
import { api, type Satellite, type Scene } from './api';
import { distanceKm, message, utc } from './format';

/** Areas at most 20 km across, the largest the server cuts out. Skagen has free AIS from the Danish authority. */
const AREAS: Record<string, { name: string; bbox: number[] }> = {
  singapore: { name: 'Singapore Strait, off Changi', bbox: [104.0, 1.18, 104.17, 1.33] },
  klang: { name: 'Port Klang anchorage, Malaysia', bbox: [101.2, 2.88, 101.37, 3.05] },
  skagen: { name: 'Skagen, Denmark (real AIS available)', bbox: [10.5, 57.64, 10.82, 57.81] },
  custom: { name: 'Other area…', bbox: [] },
};

const SIDES = ['West (longitude)', 'South (latitude)', 'East (longitude)', 'North (latitude)'];
const MAX_KM = 20;

/** Width and height of an area, in km. */
function sizeKm([w, s, e, n]: number[]) {
  const mid = (s + n) / 2;
  return [distanceKm({ lat: mid, lon: w }, { lat: mid, lon: e }), distanceKm({ lat: s, lon: w }, { lat: n, lon: w })];
}

const KINDS: Record<Satellite, { name: string; hint: string; days: number }> = {
  'sentinel-1': {
    name: 'Radar (Sentinel-1)',
    hint: 'Radar sees ships and oil slicks through cloud, day and night, at 10 m per pixel. Each place is pictured every few days.',
    days: 14,
  },
  'sentinel-2': {
    name: 'Optical (Sentinel-2)',
    hint: 'A true-colour photo at 10 m per pixel, by day only; clouds hide the sea. Pick a picture with little cloud. Each place is pictured every 5 days.',
    days: 30,
  },
  landsat: {
    name: 'Thermal (Landsat 8 and 9)',
    hint: 'Sea surface temperature, measured at 100 m: shows large ships, fires and flares, never people or life rafts. Clouds hide the sea. Each place is pictured every 8 days.',
    days: 60,
  },
};

/**
 * Finds real satellite pictures of an area (radar, optical or thermal) and brings one in to analyse. With view, the
 * area can also be what the map shows.
 */
export function SentinelPanel({ onDone, view, heading = true }: { onDone: (imageId: string) => void; view?: number[] | null; heading?: boolean }) {
  const [satellite, setSatellite] = useState<Satellite>('sentinel-1');
  const [area, setArea] = useState('singapore');
  const [custom, setCustom] = useState(['', '', '', '']);
  const [days, setDays] = useState(14);
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [working, setWorking] = useState<{ id: string; step: string } | null>(null);
  const [error, setError] = useState('');

  const bbox = area === 'custom' ? custom.map(Number) : area === 'view' ? (view ?? []).map((v) => Math.round(v * 1e4) / 1e4) : AREAS[area].bbox;
  const [wide, high] = bbox.length === 4 ? sizeKm(bbox) : [0, 0];
  const tooBig = area === 'view' && (wide > MAX_KM || high > MAX_KM);

  async function search(e: FormEvent) {
    e.preventDefault();
    setError('');
    setScenes(null);
    setSearching(true);
    try {
      setScenes(await api.scenes(bbox, days, satellite));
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
      const image = await api.importScene(scene.id, bbox, satellite);
      setWorking({ id: scene.id, step: satellite === 'landsat' ? 'Finding warm spots…' : 'Finding ships…' });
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
      {heading && <h3>Real satellite pictures</h3>}
      <label>
        Picture type
        <select value={satellite} onChange={(e) => {
          const next = e.target.value as Satellite;
          setSatellite(next);
          setDays(KINDS[next].days);
          setScenes(null);
        }}>
          {Object.entries(KINDS).map(([key, k]) => <option key={key} value={key}>{k.name}</option>)}
        </select>
      </label>
      <p className="hint">{KINDS[satellite].hint} Pictures arrive about a day after they are taken. All are free.</p>
      <label>
        Area
        <select value={area} onChange={(e) => { setArea(e.target.value); setScenes(null); }}>
          {view && <option value="view">The map's view</option>}
          {Object.entries(AREAS).map(([key, a]) => <option key={key} value={key}>{a.name}</option>)}
        </select>
      </label>
      {area === 'view' && (
        <p className="hint" role="status">
          {tooBig
            ? `The map shows ${Math.round(wide)} × ${Math.round(high)} km. Zoom in until it shows ${MAX_KM} km or less across.`
            : `${wide.toFixed(1)} × ${high.toFixed(1)} km, as the map shows it now.`}
        </p>
      )}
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
          {satellite !== 'sentinel-1' && <option value={180}>180 days</option>}
        </select>
      </label>
      <button className="primary" disabled={searching || !!working || tooBig}>{searching ? 'Searching…' : 'Find pictures'}</button>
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
                    {s.satellite}
                    {s.mission === 'sentinel-1' && <> · {s.orbit ?? 'unknown'} orbit{s.relativeOrbit != null && ` ${s.relativeOrbit}`}</>}
                    {' '}· covers {s.coverPct}% of the area
                    {s.cloudPct != null && <> · {s.cloudPct}% cloud over the whole scene</>}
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
