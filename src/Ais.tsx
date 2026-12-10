import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type AisImport, type SatImage, type VesselCheck } from './api';
import { message, utc } from './format';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const metres = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
const span = (i: AisImport) => (i.firstAt && i.lastAt ? `${utc(i.firstAt)} to ${i.lastAt.slice(11, 16)} UTC` : '');

export const VERDICT: Record<VesselCheck['verdict'], { badge: string; text: string }> = {
  MATCHED: { badge: 'CONFIRMED', text: 'Reports over AIS' },
  DARK: { badge: 'dark', text: 'No AIS signal' },
  NO_AIS_DATA: { badge: 'REJECTED', text: 'AIS not checked' },
};

/** Whether a vessel in the picture reports itself over AIS, and which ship it is if it does. */
export function AisSection({ check, coverage }: { check: VesselCheck | undefined; coverage: string | undefined }) {
  if (!check) return null;
  const s = check.ship;
  const v = VERDICT[check.verdict];
  return (
    <section className="stack">
      <h3>AIS</h3>
      <p>
        <span className={`badge ${v.badge}`}>{check.verdict === 'DARK' && <span aria-hidden="true">⚠ </span>}{v.text}</span>
      </p>
      <p>{check.explanation}</p>
      {s && (
        <dl className="facts">
          <div><dt>Ship</dt><dd>{s.name ?? 'No name given'}{s.type && ` · ${s.type}`}</dd></div>
          <div><dt>MMSI</dt><dd>{s.mmsi}</dd></div>
          {s.sogKn !== null && <div><dt>Moving</dt><dd>{s.sogKn.toFixed(1)} kn{s.cogDeg !== null && ` toward ${compass(s.cogDeg)} (${Math.round(s.cogDeg)}°)`}</dd></div>}
          <div><dt>Last report</dt><dd>{utc(s.reportAt)}</dd></div>
          {check.distanceM !== null && <div><dt>Distance</dt><dd>{metres(check.distanceM)} from the AIS position, {metres(s.toleranceM)} allowed</dd></div>}
        </dl>
      )}
      {check.verdict === 'NO_AIS_DATA' && <p className="hint">Load AIS positions for this place and time on the New image tab.</p>}
      {coverage && check.verdict !== 'NO_AIS_DATA' && <p className="hint">{coverage}.</p>}
    </section>
  );
}

/** Loads a CSV file of AIS positions, to tell ships that report themselves from dark ones. */
/** Roughly the waters the Danish Maritime Authority's receivers hear, as the server checks. */
function inDanishWaters(image: SatImage) {
  const lon = (image.bbox[0] + image.bbox[2]) / 2;
  const lat = (image.bbox[1] + image.bbox[3]) / 2;
  return lon >= 2.5 && lon <= 17.5 && lat >= 53 && lat <= 59.5;
}

export function AisPanel({ image, onDone }: { image?: SatImage; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<AisImport | null>(null);
  const [recent, setRecent] = useState<AisImport[]>([]);

  useEffect(() => {
    api.aisImports().then(setRecent, () => setRecent([]));
  }, [done]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError('');
    setDone(null);
    try {
      setDone(await api.loadAis(new FormData(form)));
      form.reset();
      onDone();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function fetchDanish(picture: SatImage) {
    setFetching(true);
    setError('');
    setDone(null);
    try {
      const loaded = await api.danishAis(picture.id);
      setDone(loaded.reduce((all, i) => ({
        ...i,
        positions: all.positions + i.positions,
        ships: all.ships + i.ships,
        duplicates: (all.duplicates ?? 0) + (i.duplicates ?? 0),
        skipped: all.skipped + i.skipped,
      })));
      onDone();
    } catch (err) {
      setError(message(err));
    } finally {
      setFetching(false);
    }
  }

  return (
    <form className="stack ais-form" onSubmit={submit}>
      <h3>AIS ship positions</h3>
      <p className="hint">
        Ships broadcast their position over AIS. A ship in a picture with no AIS signal is flagged as a possible dark vessel.
        Use a CSV with MMSI, time, latitude and longitude columns, or a ZIP holding one. Files from NOAA MarineCadastre and
        the Danish Maritime Authority work as they are. Times without a zone are read as UTC.
      </p>
      {image && inDanishWaters(image) && (
        <div className="stack danish">
          <p className="hint">
            The Danish Maritime Authority publishes every AIS position in Danish waters, free. Fetching downloads that day's
            file (about 600 MB) and keeps only ships near the chosen picture within an hour of it. It takes a few minutes.
          </p>
          <button type="button" disabled={fetching || busy} onClick={() => fetchDanish(image)}>
            {fetching ? 'Downloading and reading…' : 'Fetch real AIS for this picture'}
          </button>
        </div>
      )}
      <label>
        CSV or ZIP file
        <input name="file" type="file" accept=".csv,.txt,.zip" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {done && (
        <p className="hint" role="status">
          Loaded {count(done.positions, 'position')} of {count(done.ships, 'ship')}{done.firstAt && ` · ${span(done)}`}
          {(done.duplicates ?? 0) > 0 && ` · ${done.duplicates!.toLocaleString('en')} repeats left out`}
          {done.skipped > 0 && ` · ${count(done.skipped, 'row')} with no ship or position left out`}
        </p>
      )}
      <button disabled={busy || fetching}>{busy ? 'Loading…' : 'Load AIS positions'}</button>
      {recent.length > 0 && (
        <ul className="list compact">
          {recent.slice(0, 5).map((i) => (
            <li key={i.id} className="muted">{i.filename} · {count(i.positions, 'position')} · {span(i)}</li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Areas of busy Danish waters, each small enough to load a whole day of (100 km a side at most). */
const DANISH_AREAS = [
  { name: 'Skagen anchorage, where ships refuel at sea', box: [10.3, 57.45, 11.0, 57.95] },
  { name: 'Great Belt, the main route into the Baltic', box: [10.7, 55.0, 11.3, 55.6] },
  { name: 'Øresund, between Copenhagen and Malmö', box: [12.4, 55.5, 12.9, 56.1] },
] as const;

/** The Danish Maritime Authority publishes each day's file a day or two later. */
function lastPublished() {
  const d = new Date(Date.now() - 2 * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Loads a whole day of real AIS in one area of Danish waters: enough for stops, meetings and gaps, which take hours
 * to show. Ships' behaviour is checked as soon as it is in.
 */
export function DanishDayLoader({ onLoaded }: { onLoaded: (loaded: AisImport) => void }) {
  const [day, setDay] = useState(lastPublished);
  const [area, setArea] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDetailsElement>(null);

  // Closes on a click elsewhere or Escape, as a menu does; not while loading, so the progress stays in view.
  useEffect(() => {
    const close = (e: Event) => {
      const d = box.current;
      if (!d?.open || busy) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [busy]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const [minLon, minLat, maxLon, maxLat] = DANISH_AREAS[area].box;
    setBusy(true);
    setError('');
    try {
      onLoaded(await api.danishDay({ day, minLon, minLat, maxLon, maxLat }));
      if (box.current) box.current.open = false;
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="day-load" ref={box}>
      <summary className="button">Load a day of real AIS</summary>
      <form className="stack day-load-form" onSubmit={submit}>
        <p className="hint">
          Every AIS report in one area of Danish waters for one day, from the Danish Maritime Authority (free). The day's
          file is about 600 MB, so this takes a few minutes; only ships in the area are kept, one report a minute.
        </p>
        <label>
          Day (UTC)
          <input type="date" value={day} max={lastPublished()} onChange={(e) => setDay(e.target.value)} required />
        </label>
        <label>
          Area
          <select value={area} onChange={(e) => setArea(Number(e.target.value))}>
            {DANISH_AREAS.map((a, i) => <option key={a.name} value={i}>{a.name}</option>)}
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Downloading and reading… a few minutes' : 'Load and check ships'}</button>
      </form>
    </details>
  );
}

/** "Loaded 118,686 positions of 248 ships, 2026-12-06 00:00 to 23:59 UTC". */
export const loadedNote = (i: AisImport) => `Loaded ${count(i.positions, 'position')} of ${count(i.ships, 'ship')}${i.firstAt ? `, ${span(i)}` : ''}.`;
