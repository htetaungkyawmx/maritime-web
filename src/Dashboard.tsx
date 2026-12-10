import { useCallback, useState } from 'react';
import { AisPanel } from './Ais';
import { api, type Alert, type Detection, type VesselHistory } from './api';
import { Thumb } from './CloseUp';
import { DetectionDetail } from './DetectionDetail';
import { message, percent, pretty, utc } from './format';
import { kind } from './kinds';
import { MapView } from './MapView';
import { MetricsPanel } from './MetricsPanel';
import { SearchForm } from './SearchForm';
import { Summary } from './Summary';
import { UploadPanel } from './UploadPanel';
import { SentinelPanel } from './SentinelPanel';
import { useAlertStream } from './useAlertStream';
import { VesselDetail, VesselsPanel } from './Vessels';
import { useImagery, useSelection } from './useImagery';

export type Tab = 'alerts' | 'detections' | 'ships' | 'upload' | 'metrics';

export function Dashboard({ title, initialTab = 'alerts' }: { title: string; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [minConfidence, setMinConfidence] = useState(0);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [history, setHistory] = useState<VesselHistory | null>(null);
  const [error, setError] = useState('');

  const fail = useCallback((e: unknown) => setError(message(e)), []);
  const { images, imageId, setImageId, detections, checks, load } = useImagery(fail);
  const selection = useSelection(fail);
  const { selected, setSelected, drift, showDrift, hour, setHour } = selection;

  const connected = useAlertStream(
    (alert) => {
      setAlerts((old) => [alert, ...old.filter((a) => a.id !== alert.id)]);
      load();
    },
    () => api.openAlerts().then(setAlerts, fail),
  );

  async function openShip(mmsi: number) {
    try {
      select(null);
      setHistory(await api.vesselHistory(mmsi));
    } catch (e) {
      fail(e);
    }
  }

  function select(d: Detection | null) {
    if (d) setHistory(null);
    selection.select(d);
  }

  function changeImage(id: string) {
    select(null);
    setImageId(id);
  }

  async function openAlert(alert: Alert) {
    if (alert.detectionId === null) {
      if (alert.mmsi !== null) openShip(alert.mmsi);
      return;
    }
    try {
      const d = await api.detection(alert.detectionId);
      setImageId(d.properties.imageId);
      select(d);
    } catch (e) {
      fail(e);
    }
  }

  async function acknowledge(alert: Alert) {
    try {
      await api.acknowledge(alert.id);
      setAlerts((old) => old.filter((a) => a.id !== alert.id));
    } catch (e) {
      fail(e);
    }
  }

  const visible = detections.filter((d) => d.properties.confidence >= minConfidence);
  const vessels = new Map(checks.flatMap((c) => c.vessels.map((v) => [v.detectionId, v] as const)));
  const tabs: [Tab, string][] = [
    ['alerts', `Alerts (${alerts.length})`],
    ['detections', `Detections (${visible.length})`],
    ['ships', 'Ships'],
    ['upload', 'New image'],
    ['metrics', 'Metrics'],
  ];

  return (
    <div className="app">
      <header>
        <h1 className="page-title">{title}</h1>
        <select aria-label="Image" value={imageId} onChange={(e) => changeImage(e.target.value)}>
          <option value="">All images</option>
          {images.map((i) => <option key={i.id} value={i.id}>{i.sensor} · {utc(i.capturedAt)} · {i.filename}</option>)}
        </select>
        {imageId && <a href={`#report/${imageId}`}>Report</a>}
        <a href={`/api/v1/detections/export.kml${imageId ? `?imageId=${imageId}` : ''}`} download title="Results as KML, for Google Earth and SAR planning tools">KML</a>
        <span className="spacer" />
        <span className={connected ? 'live on' : 'live'}>{connected ? 'Live' : 'Reconnecting…'}</span>
      </header>

      <Summary detections={visible} alerts={alerts} images={imageId ? images.filter((i) => i.id === imageId) : images} checks={checks} />

      <main>
        <MapView image={images.find((i) => i.id === imageId)} detections={visible} checks={checks} selected={selected} drift={drift} hour={hour} onHour={setHour} onSelect={select} history={history} />

        <aside>
          {error && (
            <p className="error" role="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>
          )}
          {history && !selected ? (
            <VesselDetail key={history.mmsi} history={history} onBack={() => setHistory(null)} onShip={openShip} />
          ) : selected ? (
            <DetectionDetail
              key={selected.id}
              detection={selected}
              ais={vessels.get(selected.id)}
              aisCoverage={checks.find((c) => c.imageId === selected.properties.imageId)?.coverage}
              drift={drift}
              hour={hour}
              onDrift={showDrift}
              onReviewed={(d) => {
                setSelected(d);
                load();
              }}
              onBack={() => select(null)}
            />
          ) : (
            <>
              <nav className="tabs">
                {tabs.map(([id, name]) => (
                  <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>
                ))}
              </nav>

              {tab === 'alerts' && (
                <ul className="list">
                  {alerts.length === 0 && <li className="muted">No open alerts.</li>}
                  {alerts.map((a) => (
                    <li key={a.id} className={`card ${a.severity}`}>
                      <button className="open with-thumb" onClick={() => openAlert(a)}>
                        {a.detectionId ? <Thumb id={a.detectionId} label={a.label} /> : <span className="thumb none" aria-hidden="true">{kind(a.label).icon}</span>}
                        <span className="text">
                          <strong>{kind(a.label).icon} {a.severity} · {a.kind === 'DARK_VESSEL' ? 'Vessel with no AIS' : kind(a.label).name}</strong>
                          {a.kind === 'SUSPICIOUS' && <Suspicion message={a.message} />}
                          <span className="muted">{percent(a.confidence)} confidence · {utc(a.createdAt)}</span>
                        </span>
                      </button>
                      <button onClick={() => acknowledge(a)}>Acknowledge</button>
                    </li>
                  ))}
                </ul>
              )}

              {tab === 'detections' && (
                <div className="stack">
                  {imageId && <SearchForm key={imageId} imageId={imageId} onDone={load} />}
                  <label>
                    Minimum confidence: {percent(minConfidence)}
                    <input type="range" min="0" max="1" step="0.05" value={minConfidence} onChange={(e) => setMinConfidence(Number(e.target.value))} />
                  </label>
                  <ul className="list">
                    {visible.length === 0 && <li className="muted">Nothing found.</li>}
                    {visible.map((d) => (
                      <li key={d.id} className="card">
                        <button className="open with-thumb" onClick={() => select(d)}>
                          <Thumb id={d.id} label={d.properties.label} />
                          <span className="text">
                            <strong><span className="dot" style={{ background: kind(d.properties.label).color }} />{kind(d.properties.label).icon} {kind(d.properties.label).name}</strong>
                            <span className="muted">
                              {percent(d.properties.confidence)} confidence
                              {vessels.get(d.id)?.verdict === 'DARK' && <> · <span className="no-ais">no AIS</span></>}
                              {vessels.get(d.id)?.verdict === 'MATCHED' && ` · ${vessels.get(d.id)!.ship!.name ?? 'on AIS'}`}
                            </span>
                          </span>
                        </button>
                        <span className={`badge ${d.properties.status}`}>{pretty(d.properties.status.toLowerCase())}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {tab === 'upload' && (
                <div className="stack">
                  <SentinelPanel
                    onDone={(id) => {
                      changeImage(id);
                      setTab('detections');
                    }}
                  />
                  <AisPanel image={images.find((i) => i.id === imageId)} onDone={load} />
                  <details className="own-file">
                    <summary>Upload your own picture</summary>
                    <UploadPanel
                      onDone={(id) => {
                        changeImage(id);
                        setTab('detections');
                      }}
                    />
                  </details>
                </div>
              )}
              {tab === 'ships' && <VesselsPanel onOpen={openShip} />}
              {tab === 'metrics' && <MetricsPanel />}
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

/** "Meeting: Met another ship … — COPENHAGEN, MMSI 220614000 (77% confidence)": the ship, then what it did. */
const SUSPICION = /^[^:]+: (.*?)(?: — (.*))?, MMSI (\d+) \(\d+% confidence\)$/;

function Suspicion({ message }: { message: string }) {
  const m = message.match(SUSPICION);
  if (!m) return <span>{message}</span>;
  const [, what, name, mmsi] = m;
  return (
    <>
      <span><b>{name ?? 'Unnamed ship'}</b> · MMSI {mmsi}</span>
      <span>{what}</span>
    </>
  );
}
