import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { AisSection } from './Ais';
import { api, type Detection, type Drift, type SearchPlan, type Status, type VesselCheck } from './api';
import { CloseUpFigure, Thumb } from './CloseUp';
import { Why } from './DetectionDetail';
import { bearing, compassPoint, DriftPanel } from './DriftPanel';
import { area, distanceKm, isMock, message, percent, position, pretty, utc, pictureName, sensorWord } from './format';
import { kind } from './kinds';
import { MapView } from './MapView';
import { SearchForm } from './SearchForm';
import { SentinelPanel } from './SentinelPanel';
import { useImagery, useSelection } from './useImagery';

const pictures = (n: number) => `${n} picture${n === 1 ? '' : 's'}`;

/** Lives may be at risk. */
const RESCUE = ['life_raft', 'person', 'capsized_boat'];
/** Listed first: people who may need rescue, then what is not yet known. */
const FIRST = [...RESCUE, 'unknown_object'];

function byUrgency(a: Detection, b: Detection) {
  const rank = (d: Detection) => {
    const i = FIRST.indexOf(d.properties.label);
    return [d.properties.status === 'REJECTED' ? 1 : 0, i < 0 ? FIRST.length : i];
  };
  const [x, y] = [rank(a), rank(b)];
  return x[0] - y[0] || x[1] - y[1] || b.properties.confidence - a.properties.confidence;
}

interface Step {
  name: string;
  note: string;
  done: boolean;
}

/** Where the operator is: picture, detection, drift, search plan. */
function Steps({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={s.name} className={s.done ? 'done' : i === current ? 'current' : undefined}>
          <span className="step-mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
          <span className="step-text">
            <strong>{s.name}<span className="sr-only">{s.done ? ': done' : ': to do'}</span></strong>
            <span className="muted">{s.note}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** One result: the close-up, why it was flagged, AIS, and the operator's review. */
function ResultDetail({ detection, check, coverage, onReviewed, onBack }: {
  detection: Detection;
  check?: VesselCheck;
  coverage?: string;
  onReviewed: (d: Detection) => void;
  onBack: () => void;
}) {
  const p = detection.properties;
  const [lon, lat] = detection.geometry.coordinates;
  const [note, setNote] = useState(p.reviewNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function review(status: Status) {
    setBusy(true);
    setError('');
    try {
      onReviewed(await api.review(detection.id, status, note));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button className="link" onClick={onBack}>← All results</button>
      <div>
        <h2>{kind(p.label).icon} {kind(p.label).name}</h2>
        <p className="muted">{position(lat, lon)}<br />Seen {utc(p.capturedAt)}</p>
        <p>
          <span className={`badge ${p.status}`}>{pretty(p.status.toLowerCase())}</span>{' '}
          <span className="badge">{percent(p.confidence)} confidence</span>{' '}
          {isMock(p.model) && <span className="badge mock">Simulated</span>}
          {check?.verdict === 'DARK' && <>{' '}<span className="badge dark"><span aria-hidden="true">⚠ </span>No AIS signal</span></>}
        </p>
      </div>
      <CloseUpFigure id={detection.id} label={p.label} />
      <section>
        <h3>Why it was flagged</h3>
        <Why explanation={p.explanation} />
      </section>
      <AisSection check={check} coverage={coverage} />
      <section className="stack">
        <h3>Review</h3>
        {p.reviewedBy && <p className="muted">{pretty(p.status.toLowerCase())} by {p.reviewedBy}</p>}
        <input aria-label="Review note" placeholder="Note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        <div className="grid2">
          <button className="confirm" disabled={busy} onClick={() => review('CONFIRMED')}>Confirm</button>
          <button className="reject" disabled={busy} onClick={() => review('REJECTED')}>False alarm</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

interface Advice {
  icon: string;
  title: string;
  items: { done: boolean; text: string }[];
}

/** What to do about the open result, from what is known about it; nothing here is guessed. */
function advise(d: Detection, check: VesselCheck | undefined, drift: Drift | null, hour: number, plan: SearchPlan | null): Advice {
  const p = d.properties;
  const k = kind(p.label);
  const items: Advice['items'] = [{ done: true, text: `${k.name} found with ${percent(p.confidence)} confidence (${p.model})` }];
  if (p.status === 'REJECTED') {
    return { icon: '✕', title: 'No action: marked as a false alarm', items: [...items, { done: true, text: `Rejected by ${p.reviewedBy ?? 'an operator'}${p.reviewNote ? `: ${p.reviewNote}` : ''}` }] };
  }
  items.push(p.status === 'CONFIRMED'
    ? { done: true, text: `Confirmed by ${p.reviewedBy ?? 'an operator'}` }
    : { done: false, text: 'Not yet checked by an operator: confirm it or mark it a false alarm' });

  if (p.label === 'vessel') {
    if (check?.verdict === 'MATCHED') {
      items.push({ done: true, text: `Reports itself on AIS as ${check.ship?.name ?? `MMSI ${check.ship?.mmsi}`}` });
      return { icon: '🚢', title: 'No action: a ship on AIS', items };
    }
    if (check?.verdict === 'DARK') {
      items.push({ done: true, text: 'No AIS signal: no ship reports itself here' });
      return { icon: '🚢', title: 'Identify the vessel', items };
    }
    items.push({ done: false, text: 'No AIS data for this place and time: load AIS on the Dashboard to check it' });
    return { icon: '🚢', title: 'Check it against AIS', items };
  }

  if (drift) {
    const at = planHourOf(drift, hour);
    const [from, to] = [drift.path[0], drift.path[at]];
    const zone = drift.spread?.hours[at];
    items.push({
      done: true,
      text: `Drifts ${distanceKm(from, to).toFixed(1)} km toward ${compassPoint(bearing(from, to))} in ${at} h${drift.ashoreHour !== null ? `; reaches shore within ${drift.ashoreHour} h` : ''}`,
    });
    if (zone) items.push({ done: true, text: `Search area at ${at} h: ${area(zone.area90Km2)} holds 90% of runs` });
    if (plan) items.push({ done: true, text: `Search plan: ${plan.pattern.split(':')[0]}` });
  } else {
    items.push({ done: false, text: 'Predict its drift (below the map) to get a search area and plan' });
  }
  if (RESCUE.includes(p.label)) return { icon: '🛟', title: 'Search and rescue', items };
  if (p.label === 'unknown_object') return { icon: '🔎', title: 'Find out what it is', items };
  return { icon: k.icon, title: `Report the ${k.name.toLowerCase()}`, items };
}

/** The hour a search plan is for: the one shown, or the end of the prediction while it shows where the object was seen. */
const planHourOf = (drift: Drift | null, hour: number) => (drift ? (hour > 0 ? Math.min(hour, drift.hours) : drift.hours) : 0);

/** The search plan for the shown hour; asked for again once the hour stops changing, not at every step of playback. */
function useSearchPlan(detectionId: string | undefined, drift: Drift | null, hour: number) {
  const [plan, setPlan] = useState<{ key: string; plan: SearchPlan | null } | null>(null);
  const planHour = planHourOf(drift, hour);
  // While the hour changes the last plan for this prediction stays, so the download does not blink during playback.
  const key = detectionId && drift ? `${detectionId}/${drift.id}` : '';
  useEffect(() => {
    if (!detectionId || !drift) return;
    let live = true;
    const wait = setTimeout(() => {
      api.searchPlan(detectionId, drift.id, planHour).then(
        (p) => live && setPlan({ key, plan: p }),
        () => live && setPlan({ key, plan: null }),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [detectionId, drift, planHour, key]);
  // A plan for another object or prediction is not this one's.
  return plan?.key === key ? plan.plan : null;
}

function ActionPanel({ detection, check, drift, hour, plan }: {
  detection: Detection | null;
  check?: VesselCheck;
  drift: Drift | null;
  hour: number;
  plan: SearchPlan | null;
}) {
  const planHour = planHourOf(drift, hour);
  if (!detection) {
    return (
      <section className="panel action-panel">
        <h2 className="panel-title">Recommended action</h2>
        <p className="muted">Pick a result to see what to do about it.</p>
      </section>
    );
  }
  const advice = advise(detection, check, drift, hour, plan);
  const base = drift && `/api/v1/detections/${detection.id}/drift/${drift.id}/search-area?hour=${planHour}`;
  return (
    <section className="panel action-panel">
      <h2 className="panel-title">Recommended action</h2>
      <p className="advice-title"><span aria-hidden="true">{advice.icon}</span> {advice.title}</p>
      <ul className="checks">
        {advice.items.map((i) => (
          <li key={i.text} className={i.done ? 'done' : 'todo'}>
            <span className="check-mark" aria-hidden="true">{i.done ? '✓' : '○'}</span>
            <span className="sr-only">{i.done ? 'Done: ' : 'To do: '}</span>
            {i.text}
          </li>
        ))}
      </ul>
      {plan && base && (
        <div className="action-buttons">
          <a className="button primary" href={`${base}&format=kml`} download>Download search plan (KML)</a>
          <a className="button" href={`${base}&format=geojson`} download>GeoJSON</a>
        </div>
      )}
    </section>
  );
}

/** Challenge 1: find hazards and people in satellite pictures, predict their drift and plan the search. */
export function Challenge1() {
  const [error, setError] = useState('');
  const fail = useCallback((e: unknown) => setError(message(e)), []);
  const { images, imageId, setImageId, detections, checks, load } = useImagery(fail);
  const { selected, setSelected, select, drift, showDrift, hour, setHour } = useSelection(fail);
  const [view, setView] = useState<'map' | 'picture'>('map');
  const [mapView, setMapView] = useState<number[] | null>(null);
  const [only, setOnly] = useState('');
  const plan = useSearchPlan(selected?.id, drift, hour);

  const image = images.find((i) => i.id === imageId);
  const vessels = new Map(checks.flatMap((c) => c.vessels.map((v) => [v.detectionId, v] as const)));
  const rank = (label: string) => (FIRST.includes(label) ? FIRST.indexOf(label) : FIRST.length);
  const counts = [...detections.reduce((m, d) => m.set(d.properties.label, (m.get(d.properties.label) ?? 0) + 1), new Map<string, number>())]
    .sort(([a], [b]) => rank(a) - rank(b));
  const shown = detections.filter((d) => !only || d.properties.label === only).sort(byUrgency);

  function changeImage(id: string) {
    select(null);
    setOnly('');
    setImageId(id);
    if (!id) setView('map');
  }

  const steps: Step[] = [
    {
      name: 'Satellite picture',
      note: image ? `${sensorWord(image.sensor)} · ${utc(image.capturedAt)}` : images.length ? `${pictures(images.length)}; choose one at the top or find a new one` : 'Find one below',
      done: !!image,
    },
    { name: 'AI detection', note: `${detections.length} found${image ? ' in this picture' : ` in ${pictures(images.length)}`}`, done: detections.length > 0 },
    {
      name: 'Drift prediction',
      note: selected ? (drift ? `${kind(selected.properties.label).name}, ${drift.hours} h ahead` : 'Not yet predicted for this result') : 'Pick a result',
      done: !!drift,
    },
    {
      name: 'Search plan',
      note: plan ? `${plan.pattern.split(':')[0]}; download it on the right` : drift ? 'Being worked out' : 'Follows from the drift',
      done: !!plan,
    },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Challenge 1 – Maritime Safety &amp; Search and Rescue</h1>
          <p className="muted">Satellite AI detection · Zero-shot search · Drift prediction · Search plans</p>
        </div>
        <span className="spacer" />
        <label className="inline-pick">
          Picture
          <select value={imageId} onChange={(e) => changeImage(e.target.value)}>
            <option value="">All pictures ({images.length})</option>
            {images.map((i) => <option key={i.id} value={i.id}>{pictureName(i)}</option>)}
          </select>
        </label>
        {imageId && <a href={`#report/${imageId}`}>Report</a>}
        <a href={`/api/v1/detections/export.kml${imageId ? `?imageId=${imageId}` : ''}`} download title="Results as KML, for Google Earth and SAR planning tools">KML</a>
      </header>
      {error && (
        <p className="error page-error" role="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>
      )}

      <div className="c1">
        <section className="panel search-panel">
          <h2 className="panel-title">Satellite search</h2>
          <Steps steps={steps} />
          <SentinelPanel heading={false} view={mapView} onDone={changeImage} />
          {imageId && (
            <div className="stack">
              <h3>Zero-shot search</h3>
              <p className="hint">Describe what to look for, or give example pictures. RemoteCLIP finds it without retraining.</p>
              <SearchForm key={imageId} imageId={imageId} onDone={load} />
            </div>
          )}
        </section>

        <section className="panel map-card">
          <div className="tabs" role="group" aria-label="What the map shows">
            <button aria-pressed={view === 'map'} onClick={() => setView('map')}>Map view</button>
            <button aria-pressed={view === 'picture'} disabled={!image} title={image ? undefined : 'Choose one picture at the top first'} onClick={() => setView('picture')}>
              Satellite image
            </button>
          </div>
          <MapView image={image} detections={shown} checks={checks} selected={selected} drift={drift} hour={hour} onHour={setHour} onSelect={select}
            view={image ? view : 'map'} onView={setMapView} compact />
        </section>

        <section className="panel results-panel">
          {selected ? (
            <ResultDetail
              key={selected.id}
              detection={selected}
              check={vessels.get(selected.id)}
              coverage={checks.find((c) => c.imageId === selected.properties.imageId)?.coverage}
              onReviewed={(d) => {
                setSelected(d);
                load();
              }}
              onBack={() => select(null)}
            />
          ) : (
            <div className="stack">
              <h2 className="panel-title">Detection results <span className="muted">({shown.length})</span></h2>
              <label>
                Show
                <select value={only} onChange={(e) => setOnly(e.target.value)}>
                  <option value="">Everything ({detections.length})</option>
                  {counts.map(([label, n]) => <option key={label} value={label}>{kind(label).name} ({n})</option>)}
                </select>
              </label>
              <ul className="list results">
                {shown.length === 0 && <li className="muted">Nothing found.</li>}
                {shown.map((d) => {
                  const k = kind(d.properties.label);
                  const [lon, lat] = d.geometry.coordinates;
                  const check = vessels.get(d.id);
                  return (
                    <li key={d.id}>
                      <button className="result" style={{ '--c': k.color } as CSSProperties} onClick={() => select(d)}>
                        <Thumb id={d.id} label={d.properties.label} />
                        <span className="text">
                          <strong>{k.icon} {k.name}</strong>
                          <span>
                            {percent(d.properties.confidence)} confidence
                            {check?.verdict === 'DARK' && <> · <span className="no-ais">no AIS</span></>}
                            {d.properties.status === 'CONFIRMED' && ' · confirmed'}
                            {d.properties.status === 'REJECTED' && ' · false alarm'}
                          </span>
                          <span className="muted">{position(lat, lon)}</span>
                        </span>
                        <span className="chevron" aria-hidden="true">›</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <DriftPanel key={selected?.id} detection={selected} drift={drift} hour={hour} onHour={setHour} onDrift={showDrift} />
        <ActionPanel detection={selected} check={selected ? vessels.get(selected.id) : undefined} drift={drift} hour={hour} plan={plan} />
      </div>
    </div>
  );
}
