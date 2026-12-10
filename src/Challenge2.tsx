import { useCallback, useEffect, useState } from 'react';
import { ActivityChart } from './ActivityChart';
import { DanishDayLoader, loadedNote } from './Ais';
import { api, type Detection, type RiskLevel, type SatImage, type VesselEvent, type VesselHistory, type VesselSummary } from './api';
import { Thumb } from './CloseUp';
import { Why } from './DetectionDetail';
import { message, percent, position, utc, sensorWord } from './format';
import { kind } from './kinds';
import { MapView } from './MapView';

const LEVEL: Record<RiskLevel, string> = { HIGH: 'High risk', MEDIUM: 'Medium risk', LOW: 'Low risk', NONE: 'Nothing found' };

const SHORT: Record<RiskLevel, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low', NONE: '' };

/** The risk level and score; {@code short} for lists, where a ship with nothing found shows none. */
export function RiskBadge({ level, score, short = false }: { level: RiskLevel; score: number; short?: boolean }) {
  const full = `${LEVEL[level]}${level !== 'NONE' ? ` (${score.toFixed(2)})` : ''}`;
  if (short && level === 'NONE') return null;
  return <span className={`risk ${level.toLowerCase()}`} title={full}>{short ? `${SHORT[level]} ${score.toFixed(2)}` : full}</span>;
}

/** Sentence ends: after a lower-case letter, digit, bracket, per cent or "UTC", before a capital or digit. */
const SENTENCE_END = /(?<=(?:[a-z0-9)%]|UTC)\.)\s+(?=[A-Z0-9])/;

/** The written summary: a sentence a paragraph, and what is worth a second look as a list. */
export function BriefingText({ text }: { text: string }) {
  return (
    <div className="briefing">
      {text.split(SENTENCE_END).map((sentence, i) => {
        const found = sentence.match(/^Worth a second look: (.*)\.$/);
        if (!found) return <p key={i}>{sentence}</p>;
        return (
          <div key={i}>
            <p className="briefing-lead">Worth a second look:</p>
            <ul>{found[1].split('; ').map((f, j) => <li key={j}>{f}</li>)}</ul>
          </div>
        );
      })}
    </div>
  );
}

/** Opens a ship: the address keeps it, so a reload or a shared link shows the same one. */
export const openShip = (mmsi: number) => {
  location.hash = `#/challenge-2/${mmsi}`;
};

const TRACK = '#5cc8ff';

/** What the marks on the map mean, for the findings and pictures this ship has. */
function TrackLegend({ history }: { history: VesselHistory }) {
  const kinds = [...new Set(history.events.map((e) => e.kind))];
  const seen = history.sightings.some((s) => s.status === 'SEEN');
  const missing = history.sightings.some((s) => s.status === 'NOT_SEEN');
  return (
    <ul className="map-legend" aria-label="Map legend">
      <li><span className="line" style={{ background: TRACK }} />AIS track</li>
      {kinds.map((k) => <li key={k}><span className="ring" style={{ borderColor: kind(k).color }} />{kind(k).name}</li>)}
      {history.portCalls?.length > 0 && <li><span className="ring" style={{ borderColor: kind('PORT_CALL').color, background: `${kind('PORT_CALL').color}59` }} />In port</li>}
      {seen && <li><span className="ring" style={{ borderColor: '#5be37d' }} />Satellite saw it</li>}
      {missing && <li><span className="ring dashed" style={{ borderColor: '#ff4d6d' }} />Satellite saw no ship</li>}
    </ul>
  );
}

function Finding({ event, history, open, onToggle, onAlerted }: {
  event: VesselEvent;
  history: VesselHistory;
  open: boolean;
  onToggle: () => void;
  onAlerted: () => void;
}) {
  const k = kind(event.kind);
  const part = history.risk.parts.find((p) => p.eventId === event.id);
  const alerted = history.alerted.includes(event.id);
  const other = event.otherMmsi === null ? null : event.otherMmsi === history.mmsi ? event.mmsi : event.otherMmsi;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function raise() {
    setBusy(true);
    setError('');
    try {
      await api.raiseAlert(event.id);
      onAlerted();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={open ? 'open' : undefined}>
      <button className="finding" aria-expanded={open} onClick={onToggle}>
        <span className="finding-icon" style={{ borderColor: k.color }} aria-hidden="true">{k.icon}</span>
        <span className="text">
          <strong>{k.name}</strong>
          <span>{event.explanation.summary}</span>
          <span className="muted">{percent(event.confidence)} sure · {utc(event.startedAt)}{part && ` · adds ${part.score.toFixed(2)}`}</span>
        </span>
        <span className="chevron" aria-hidden="true">{open ? '⌄' : '›'}</span>
      </button>
      {open && (
        <div className="finding-detail stack">
          <Why explanation={event.explanation} />
          {part ? <p className="hint">In the score: {part.why}.</p> : <p className="hint">Not in the score: a stronger finding of this kind counts instead.</p>}
          <div className="row-buttons">
            {alerted ? <span className="ok">✓ Alert raised</span> : <button disabled={busy} onClick={raise}>{busy ? 'Raising…' : 'Raise alert'}</button>}
            {other !== null && <button className="link" onClick={() => openShip(other)}>Open the other ship (MMSI {other})</button>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}
    </li>
  );
}

/** Challenge 2: suspicious behaviour in ships' AIS tracks, backed or weakened by satellite pictures, as a report. */
export function Challenge2({ mmsi: wanted }: { mmsi: number | null }) {
  const [ships, setShips] = useState<VesselSummary[] | null>(null);
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<VesselHistory | null>(null);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<'track' | 'satellite' | 'timeline'>('track');
  const [openId, setOpenId] = useState('');
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const [images, setImages] = useState<SatImage[]>([]);
  const [pictureId, setPictureId] = useState('');
  const [seen, setSeen] = useState<Detection[]>([]);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const fail = useCallback((e: unknown) => setError(message(e)), []);
  const loadShips = useCallback(() => api.vessels().then(setShips, fail), [fail]);
  useEffect(() => {
    loadShips();
    api.images().then(setImages, () => setImages([]));
  }, [loadShips]);

  const mmsi = wanted ?? ships?.[0]?.mmsi ?? null;
  useEffect(() => {
    setOpenId('');
    setFocus(null);
    setPictureId('');
    setTab('track');
  }, [mmsi]);
  useEffect(() => {
    if (mmsi === null) return;
    let live = true;
    setError('');
    api.vesselHistory(mmsi).then(
      (h) => {
        if (!live) return;
        setHistory(h);
        Promise.all(h.sightings.filter((s) => s.detectionId).map((s) => api.detection(s.detectionId!).catch(() => null)))
          .then((found) => live && setSeen(found.filter((d): d is Detection => d !== null)));
      },
      (e) => {
        if (!live) return;
        setHistory(null);
        fail(e);
      },
    );
    return () => {
      live = false;
    };
  }, [mmsi, version, fail]);

  async function checkAgain(loaded?: string) {
    setChecking(true);
    setNote(loaded ? `${loaded} Checking the ships…` : '');
    try {
      const a = await api.analyseVessels();
      setNote(`${loaded ? loaded + ' ' : ''}${a.ships} ships, ${a.reports.toLocaleString()} AIS reports checked; ${a.added} new finding${a.added === 1 ? '' : 's'}.`);
      await loadShips();
      setVersion((v) => v + 1);
    } catch (e) {
      fail(e);
    } finally {
      setChecking(false);
    }
  }

  const words = query.trim().toLowerCase();
  const shown = (ships ?? []).filter((s) => !words || String(s.mmsi).startsWith(words) || (s.name ?? '').toLowerCase().includes(words));
  const asMmsi = /^\d{9}$/.test(words) && !shown.some((s) => String(s.mmsi) === words) ? Number(words) : null;
  const from = ships?.length ? ships.reduce((a, s) => (s.first < a ? s.first : a), ships[0].first) : null;
  const to = ships?.length ? ships.reduce((a, s) => (s.last > a ? s.last : a), ships[0].last) : null;

  const h = history && history.mmsi === mmsi ? history : null;
  const findings = h ? [...h.events].sort((a, b) => b.confidence - a.confidence) : [];
  const sighting = h?.sightings.find((s) => s.imageId === pictureId) ?? h?.sightings[0];
  const picture = sighting && images.find((i) => i.id === sighting.imageId);
  const target = h?.risk.parts.find((p) => !h.alerted.includes(p.eventId));
  const photo = seen.find((d) => h?.sightings.some((s) => s.detectionId === d.id && s.status === 'SEEN'));

  function toggle(e: VesselEvent) {
    const opening = openId !== e.id;
    setOpenId(opening ? e.id : '');
    if (opening) {
      setFocus([e.lat, e.lon]);
      setTab('track');
    }
  }

  const noop = () => {};
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Challenge 2 – Maritime Intelligence &amp; Suspicious Behaviour Detection</h1>
          <p className="muted">AIS behaviour analysis · Activity reconstruction · Satellite evidence · Alerts</p>
        </div>
        <span className="spacer" />
        {from && to && <span className="muted">AIS loaded: {utc(from)} to {utc(to)}</span>}
        <button onClick={() => checkAgain()} disabled={checking}>{checking ? 'Checking…' : 'Check all AIS again'}</button>
        <DanishDayLoader onLoaded={(i) => checkAgain(loadedNote(i))} />
      </header>
      {(error || note) && (
        <p className={error ? 'error page-error' : 'hint page-error'} role={error ? 'alert' : 'status'}>
          {error || note} <button className="link" onClick={() => (error ? setError('') : setNote(''))}>Dismiss</button>
        </p>
      )}

      <div className="c2">
        <section className="panel ship-panel">
          <h2 className="panel-title">Vessel search</h2>
          <input type="search" placeholder="MMSI or vessel name" aria-label="Find a vessel by MMSI or name" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          {asMmsi !== null && <button className="link" onClick={() => openShip(asMmsi)}>Open MMSI {asMmsi}</button>}

          {h && (
            <div className="ship-card">
              {photo ? <Thumb id={photo.id} label="vessel" /> : <span className="thumb none" aria-hidden="true">🚢</span>}
              <div className="text">
                <strong>{h.name ?? 'Unnamed ship'}</strong>
                <span>MMSI {h.mmsi}</span>
                {h.kind && <span>Type: {h.kind}</span>}
                <span className="muted">{h.reports.toLocaleString()} AIS reports, {utc(h.first)} to {utc(h.last)}</span>
                <a href={`/api/v1/vessels/${h.mmsi}/track.kml`} download>Track as KML</a>
              </div>
            </div>
          )}

          <h3 className="ships-head">Ships in the loaded AIS <span className="muted">({shown.length})</span></h3>
          <div className="ship-scroll">
            {ships === null && !error && <p className="muted">Loading…</p>}
            {ships?.length === 0 && <p className="muted">No AIS loaded yet. Load AIS positions on the Dashboard (New image tab).</p>}
            <ul className="list ships">
              {shown.slice(0, 300).map((s) => (
                <li key={s.mmsi}>
                  <button className="ship-row" aria-current={s.mmsi === mmsi ? 'true' : undefined} onClick={() => openShip(s.mmsi)}>
                    <span className="ship-top">
                      <strong>{s.name ?? 'Unnamed ship'}</strong>
                      <RiskBadge level={s.level} score={s.risk} short />
                    </span>
                    <span className="muted">MMSI {s.mmsi}{s.kind && ` · ${s.kind}`}</span>
                    <span className="muted">{s.events} finding{s.events === 1 ? '' : 's'} · {s.reports.toLocaleString()} reports</span>
                  </button>
                </li>
              ))}
            </ul>
            {shown.length > 300 && <p className="hint">Showing the 300 most worth a look; search to find others.</p>}
          </div>
        </section>

        <section className="panel map-card">
          <div className="tabs" role="group" aria-label="What the middle shows">
            <button aria-pressed={tab === 'track'} onClick={() => setTab('track')}>Track &amp; activity</button>
            <button aria-pressed={tab === 'satellite'} onClick={() => setTab('satellite')}>Satellite view</button>
            <button aria-pressed={tab === 'timeline'} onClick={() => setTab('timeline')}>Activity timeline</button>
          </div>
          {!h && <p className="muted">{mmsi === null ? 'Pick a ship.' : 'Loading the ship…'}</p>}
          {h && tab === 'track' && (
            <div className="map-holder">
              <MapView image={undefined} detections={[]} checks={[]} selected={null} drift={null} hour={0} onHour={noop} onSelect={noop}
                history={h} focusOn={focus} compact />
              <TrackLegend history={h} />
            </div>
          )}
          {h && tab === 'satellite' && (
            sighting ? (
              <>
                <label className="inline-pick">
                  Picture
                  <select value={sighting.imageId} onChange={(e) => setPictureId(e.target.value)}>
                    {h.sightings.map((s) => (
                      <option key={s.imageId} value={s.imageId}>
                        {s.satellite} · {utc(s.capturedAt)} · {s.status === 'SEEN' ? 'saw it' : 'saw no ship'}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="map-holder">
                  <MapView key={sighting.imageId} image={picture} detections={seen.filter((d) => d.properties.imageId === sighting.imageId)} checks={[]}
                    selected={null} drift={null} hour={0} onHour={noop} onSelect={noop} history={h} view={picture ? 'picture' : 'map'}
                    focusOn={[sighting.aisLat, sighting.aisLon]} compact />
                  <TrackLegend history={h} />
                </div>
                <p className="hint">{sighting.note}</p>
              </>
            ) : (
              <p className="muted">
                No satellite picture loaded here was taken while this ship was in view. Find one for its area and time on
                the Challenge 1 page; it is then checked against this track.
              </p>
            )
          )}
          {h && tab === 'timeline' && <ActivityChart history={h} />}
        </section>

        <section className="panel analysis-panel">
          <div className="panel-head">
            <h2 className="panel-title">Behaviour analysis</h2>
            {h && <RiskBadge level={h.risk.level} score={h.risk.score} />}
          </div>
          <p className="hint">
            Rules on the AIS track. Each kind of finding adds its weight × how sure it is (the strongest of each kind
            only); a reason to look, not proof.
          </p>
          {h && findings.length === 0 && <p className="muted">Nothing in this ship's AIS track is worth a second look.</p>}
          <ul className="findings">
            {h && findings.map((e) => (
              <Finding key={e.id} event={e} history={h} open={openId === e.id} onToggle={() => toggle(e)}
                onAlerted={() => setVersion((v) => v + 1)} />
            ))}
          </ul>
        </section>

        <section className="panel activity-panel">
          <h2 className="panel-title">Activity reconstruction</h2>
          {h && (
            <ol className="activity">
              {h.timeline.map((t, i) => {
                const color = t.what === 'AIS' ? 'var(--muted)' : t.what === 'SEEN' ? '#5be37d' : t.what === 'NOT_SEEN' ? '#ff4d6d' : kind(t.what).color;
                return (
                  <li key={i}>
                    <span className="dot" style={{ background: color }} aria-hidden="true" />
                    <span className="what">
                      <span className="when">{utc(t.at)}</span>
                      <span>{t.text}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="panel evidence-panel">
          <h2 className="panel-title">Supporting evidence</h2>
          {h && (
            <ul className="evidence">
              {h.sightings.map((s) => (
                <li key={s.imageId}>
                  {s.detectionId ? <Thumb id={s.detectionId} label="vessel" /> : <span className="thumb none" aria-hidden="true">🛰️</span>}
                  <span className="text">
                    <strong>{s.status === 'SEEN' ? 'Satellite saw it' : 'Satellite saw no ship'}</strong>
                    <span>{s.satellite} · {sensorWord(s.sensor)} · {utc(s.capturedAt)}</span>
                    <span className="muted">{s.note}</span>
                    <button className="link" onClick={() => { setPictureId(s.imageId); setTab('satellite'); }}>View the picture</button>
                  </span>
                </li>
              ))}
              {h.events.filter((e) => e.kind === 'MEETING').map((e) => {
                const other = e.otherMmsi === h.mmsi ? e.mmsi : e.otherMmsi!;
                return (
                  <li key={e.id}>
                    <span className="thumb none" aria-hidden="true">{kind('MEETING').icon}</span>
                    <span className="text">
                      <strong>Close to MMSI {other}</strong>
                      <span>{e.explanation.summary}</span>
                      <span className="muted">{position(e.lat, e.lon)} · {utc(e.startedAt)}</span>
                      <button className="link" onClick={() => openShip(other)}>Open that ship</button>
                    </span>
                  </li>
                );
              })}
              {h.sightings.length === 0 && !h.events.some((e) => e.kind === 'MEETING') && (
                <li className="muted">No satellite picture loaded here was taken while it was in view, and it met no other ship.</li>
              )}
            </ul>
          )}
        </section>

        <section className="panel summary-panel">
          <h2 className="panel-title">Intelligence summary</h2>
          {h && (
            <>
              <BriefingText text={h.summary} />
              <div className="action-buttons">
                <a className="button" href={`#vessel-report/${h.mmsi}`}>Export report</a>
                {target ? (
                  <RaiseButton eventId={target.eventId} label={`Raise alert: ${kind(target.kind).name}`} onDone={() => setVersion((v) => v + 1)} onError={fail} />
                ) : (
                  h.risk.parts.length > 0 && <span className="ok">✓ Alerts raised for every finding in the score</span>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function RaiseButton({ eventId, label, onDone, onError }: { eventId: string; label: string; onDone: () => void; onError: (e: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="primary" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        await api.raiseAlert(eventId);
        onDone();
      } catch (e) {
        onError(e);
      } finally {
        setBusy(false);
      }
    }}>
      {busy ? 'Raising…' : label}
    </button>
  );
}
