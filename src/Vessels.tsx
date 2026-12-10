import { useEffect, useState } from 'react';
import { api, type VesselEvent, type VesselHistory } from './api';
import { message, percent, utc } from './format';
import { kind } from './kinds';
import { Why } from './DetectionDetail';

interface Group { top: VesselEvent; count: number; first: string; last: string }

/** Findings of one kind for one ship (and, for a meeting, one other ship) as one: the strongest, and how many. */
function grouped(events: VesselEvent[]): Group[] {
  const groups = new Map<string, Group>();
  for (const e of events) {
    const key = `${e.mmsi}-${e.kind}-${e.otherMmsi ?? ''}`;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { top: e, count: 1, first: e.startedAt, last: e.startedAt });
      continue;
    }
    g.count++;
    if (e.confidence > g.top.confidence) g.top = e;
    if (Date.parse(e.startedAt) < Date.parse(g.first)) g.first = e.startedAt;
    if (Date.parse(e.startedAt) > Date.parse(g.last)) g.last = e.startedAt;
  }
  return [...groups.values()].sort((a, b) => b.top.confidence - a.top.confidence);
}

/** Behaviour worth a second look in ships' AIS tracks, most certain first. */
export function VesselsPanel({ onOpen }: { onOpen: (mmsi: number) => void }) {
  const [events, setEvents] = useState<VesselEvent[] | null>(null);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = () => api.vesselEvents().then(setEvents, (e) => setError(message(e)));
  useEffect(() => {
    load();
  }, []);

  async function analyse() {
    setError('');
    setWorking(true);
    try {
      const a = await api.analyseVessels();
      setNote(`${a.ships} ships, ${a.reports.toLocaleString()} AIS reports checked; ${a.added} new finding${a.added === 1 ? '' : 's'}.`);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="stack">
      <p className="hint">
        Ships' AIS tracks are checked for going silent at sea, waiting or drifting at sea, meeting another ship at sea,
        impossible jumps and changed names. Satellite pictures taken at the time back findings up or weaken them. Each
        is a reason to look, not proof. Checked again each time AIS is loaded.
      </p>
      <button onClick={analyse} disabled={working}>{working ? 'Checking…' : 'Check all loaded AIS again'}</button>
      {note && <p className="hint" role="status">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {events === null && !error && <p className="muted">Loading…</p>}
      {events?.length === 0 && <p className="muted">Nothing found. Load AIS for a day or more (New image tab) to see ships' behaviour.</p>}
      <ul className="list">
        {events && grouped(events).map(({ top: e, count, first, last }) => (
          <li key={e.id} className="card">
            <button className="open" onClick={() => onOpen(e.mmsi)}>
              <strong><span className="dot" style={{ background: kind(e.kind).color }} />{kind(e.kind).icon} {kind(e.kind).name} · {e.name ?? `MMSI ${e.mmsi}`}</strong>
              <span>{e.explanation.summary}</span>
              <span className="muted">
                {percent(e.confidence)} · {utc(e.startedAt)}
                {count > 1 && ` · the strongest of ${count}, ${utc(first)} to ${utc(last)}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One ship's past, reconstructed from AIS and satellite pictures. */
export function VesselDetail({ history, onBack, onShip }: { history: VesselHistory; onBack: () => void; onShip: (mmsi: number) => void }) {
  return (
    <div className="stack detail">
      <button className="link" onClick={onBack}>← Back</button>
      <h3>🚢 {history.name ?? 'Unnamed ship'}</h3>
      <p className="muted">
        MMSI {history.mmsi}{history.kind && ` · ${history.kind}`} · {history.reports.toLocaleString()} AIS reports from {utc(history.first)} to {utc(history.last)}
      </p>

      <p><a href={`/api/v1/vessels/${history.mmsi}/track.kml`} download>Download track as KML</a></p>

      <h4>What it did</h4>
      <ol className="timeline">
        {history.timeline.map((t, i) => (
          <li key={i}>
            <span className="muted">{utc(t.at)}</span>{' '}
            <strong>{t.what === 'AIS' ? '📍' : t.what === 'SEEN' ? '🛰️' : t.what === 'NOT_SEEN' ? '🛰️❓' : kind(t.what).icon}</strong> {t.text}
          </li>
        ))}
      </ol>

      {history.events.map((e) => (
        <details key={e.id} className="box" open={history.events.length <= 2}>
          <summary>
            {kind(e.kind).icon} <strong>{kind(e.kind).name}</strong> · {percent(e.confidence)}
          </summary>
          <Why explanation={e.explanation} />
          {e.otherMmsi !== null && (
            <button className="link" onClick={() => onShip(e.otherMmsi === history.mmsi ? e.mmsi : e.otherMmsi!)}>
              Open the other ship
            </button>
          )}
        </details>
      ))}
      {history.sightings.length === 0 && <p className="hint">No satellite picture in the dashboard was taken while this ship was in it.</p>}
    </div>
  );
}
