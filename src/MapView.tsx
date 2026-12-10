import L from 'leaflet';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AttributionControl, Circle, CircleMarker, ImageOverlay, MapContainer, Marker, Polygon, Polyline, Rectangle, ScaleControl, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { AisCheck, AisShip, Detection, Drift, SatImage, VesselHistory } from './api';
import { area, distanceKm, percent } from './format';
import { kind, type Kind } from './kinds';
import { LayerPanel, useLayers } from './Layers';

type Bounds = [[number, number], [number, number]];

const DRIFT_COLOR = '#5cc8ff';
const ZONE_COLOR = '#f1f5f9';
/** Least to most crowded runs. */
const HEAT = ['#ffe066', '#ffb020', '#ff7a3d', '#ff3b3b'];

const rings = (zone: number[][][]) => zone.map((ring) => ring.map(([lon, lat]): [number, number] => [lat, lon]));

/**
 * A round badge with the object's icon; the ring shows whether it was checked, and which one is open.
 * A vessel with no AIS signal gets a warning mark; one on AIS a small arrow showing where it is heading.
 */
function pin(k: Kind, status: Detection['properties']['status'], active: boolean, ais: 'dark' | AisShip | undefined) {
  const size = active ? 38 : 30;
  const badge = ais && ais !== 'dark'
    ? `<svg class="ais-badge" viewBox="0 0 16 16"><path d="M8 2.5 12 13 8 11 4 13z" style="transform:rotate(${ais.cogDeg ?? 0}deg);transform-origin:8px 8px"/></svg>`
    : '';
  return L.divIcon({
    className: '',
    html: `<div class="pin ${status}${active ? ' active' : ''}${ais === 'dark' ? ' dark' : ''}" style="--c:${k.color}">${k.icon}${badge}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** An AIS ship: an arrow pointing where it is going, hollow when the picture shows no ship there. */
function aisIcon(ship: AisShip) {
  const toward = ship.cogDeg ?? 0;
  const shape = ship.cogDeg === null ? '<circle cx="8" cy="8" r="4"/>' : '<path d="M8 1.5 12.5 14 8 11.5 3.5 14z"/>';
  return L.divIcon({
    className: '',
    html: `<svg class="ais-ship ${ship.seen ?? ''}" viewBox="0 0 16 16" style="transform:rotate(${toward}deg)">${shape}</svg>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

const SEEN_NOTE: Record<string, string> = {
  MATCHED: 'matches the ship in the picture',
  NOT_SEEN: 'no ship in the picture here',
  NEAR_SHORE: 'in port or by the shore',
};

function around(points: [number, number][]): Bounds | null {
  if (points.length === 0) return null;
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  return [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]];
}

/** Pictures further apart than this are of different places: the map then opens on the newest one's. */
const REGION_DEG = 5;

/** Where the newest picture's finds are, with any others near them: one region rather than the whole world. */
function newestRegion(detections: Detection[]): Bounds | null {
  if (detections.length === 0) return null;
  const newest = detections.reduce((a, b) => (Date.parse(a.properties.capturedAt) >= Date.parse(b.properties.capturedAt) ? a : b));
  const [lon0, lat0] = newest.geometry.coordinates;
  return around(detections.map((d): [number, number] => [d.geometry.coordinates[1], d.geometry.coordinates[0]])
    .filter(([lat, lon]) => Math.abs(lat - lat0) < REGION_DEG && Math.abs(lon - lon0) < REGION_DEG));
}

/** Roughly where a label sits on screen, in pixels from its marker: to the right, from GAP to GAP + LABEL_W. */
const LABEL_GAP = 12;
const LABEL_W = 170;
const LABEL_H = 22;
/** Half the size of a marker's icon, in pixels. */
const ICON = 15;
/** People who may need rescue first, then what is not yet known, then the rest. */
const LABEL_FIRST = ['life_raft', 'person', 'unknown_object'];

/**
 * Which markers have room for a label at this zoom: labels that would cover each other, or another labelled marker,
 * are left for the mouse to show. The open one goes first, then the kinds in LABEL_FIRST, then the more confident.
 * Worked out again after every zoom, whatever caused it.
 */
function Room({ detections, others, selected, onChange }: {
  detections: Detection[];
  /** Other named marks, such as AIS ships a picture does not show: labelled after the detections, where there is room */
  others: { id: string; lat: number; lon: number }[];
  selected?: string;
  onChange: (ids: Set<string>) => void;
}) {
  const map = useMap();
  const latest = useRef({ detections, others, selected, onChange });
  latest.current = { detections, others, selected, onChange };
  const work = useCallback(() => {
    const { detections, others, selected, onChange } = latest.current;
    const rank = (d: Detection) => {
      const first = LABEL_FIRST.indexOf(d.properties.label);
      return [d.id === selected ? 0 : 1, first < 0 ? LABEL_FIRST.length : first, -d.properties.confidence];
    };
    const order = [...detections].sort((a, b) => {
      const [x, y] = [rank(a), rank(b)];
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    });
    type Box = { x0: number; y0: number; x1: number; y1: number };
    const apart = (a: Box, b: Box) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
    const taken: Box[] = [];
    const ids = new Set<string>();
    const marks = [
      ...order.map((d) => ({ id: d.id, lat: d.geometry.coordinates[1], lon: d.geometry.coordinates[0] })),
      ...others,
    ];
    for (const m of marks) {
      const p = map.latLngToLayerPoint([m.lat, m.lon]);
      const icon = { x0: p.x - ICON, y0: p.y - ICON, x1: p.x + ICON, y1: p.y + ICON };
      const label = { x0: p.x + LABEL_GAP, y0: p.y - LABEL_H / 2, x1: p.x + LABEL_GAP + LABEL_W, y1: p.y + LABEL_H / 2 };
      if (taken.every((t) => apart(t, label) && apart(t, icon))) {
        taken.push(icon, label);
        ids.add(m.id);
      }
    }
    onChange(ids);
  }, [map]);
  // Registered once: useMapEvents swaps its handler on every render, and Focus's fitBounds (not animated) fires
  // zoomend in that gap, which left the labels worked out for the old zoom.
  useEffect(() => {
    map.on('zoomend', work);
    return () => {
      map.off('zoomend', work);
    };
  }, [map, work]);
  const key = detections.map((d) => d.id).join() + others.map((o) => o.id).join() + selected;
  useEffect(work, [key, work]);
  return null;
}

/** Fits the map to the bounds, keeping clear of the layer panel (left) and the playback bar (bottom). */
function Focus({ bounds, left, bottom, maxZoom }: { bounds: Bounds | null; left: number; bottom: number; maxZoom: number }) {
  const map = useMap();
  const key = JSON.stringify(bounds);
  useEffect(() => {
    const b = JSON.parse(key) as Bounds | null;
    // Not animated: Leaflet ignores a new target while it is still animating to the last one.
    // On a narrow map, giving the panel its full width would leave too little room to show anything.
    const clear = Math.min(left, map.getSize().x * 0.3);
    if (b) map.fitBounds(b, { paddingTopLeft: [clear, 40], paddingBottomRight: [40, bottom], maxZoom, animate: false });
    // Only a new place to show moves the map; opening the panel or a drift bar does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map, maxZoom]);
  return null;
}

/**
 * The drift runs at this hour as dots, hotter where they crowd together. All on one canvas: there are many,
 * and they are redrawn every hour while playing.
 */
function Cloud({ points }: { points: [number, number][] }) {
  const map = useMap();
  const [renderer] = useState(() => L.canvas({ padding: 0.5 }));
  useEffect(() => {
    const layer = L.layerGroup().addTo(map);
    const scale = Math.cos((points[0]?.[1] ?? 0) * (Math.PI / 180));
    // How crowded: the distance to the 8th nearest other run (small = crowded).
    const crowd = points.map(([lon, lat]) => {
      const d = points.map(([x, y]) => ((x - lon) * scale) ** 2 + (y - lat) ** 2).sort((a, b) => a - b);
      return d[Math.min(8, d.length - 1)];
    });
    const order = points.map((_, i) => i).sort((a, b) => crowd[b] - crowd[a]); // sparse first, so crowded dots sit on top
    order.forEach((i, rank) => {
      const [lon, lat] = points[i];
      const color = HEAT[Math.min(HEAT.length - 1, Math.floor((rank / points.length) * HEAT.length))];
      L.circleMarker([lat, lon], { renderer, radius: 3, stroke: false, fillColor: color, fillOpacity: 0.85, interactive: false }).addTo(layer);
    });
    return () => {
      layer.remove();
    };
  }, [map, renderer, points]);
  return null;
}

const Icon = {
  restart: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h2v10H3zM13 3v10L6 8z" /></svg>,
  play: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13.5 8z" /></svg>,
  pause: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z" /></svg>,
};

/** Plays the drift hour by hour, like a video, with the distance and search area at each hour. */
function Playback({ drift, hour, onHour }: { drift: Drift; hour: number; onHour: (hour: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const end = drift.hours;

  useEffect(() => {
    if (!playing) return;
    if (hour >= end) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => onHour(hour + 1), 600 / speed);
    return () => clearTimeout(timer);
  }, [playing, hour, speed, end, onHour]);

  function toggle() {
    if (!playing && hour >= end) onHour(0);
    setPlaying(!playing);
  }

  const step = drift.path[hour];
  const zone = drift.spread?.hours[hour];
  return (
    <div className="playback">
      <button className="icon" aria-label="Back to the start" title="Back to the start" onClick={() => { setPlaying(false); onHour(0); }}>{Icon.restart}</button>
      <button className="icon play" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={toggle}>{playing ? Icon.pause : Icon.play}</button>
      <div className="speeds" role="group" aria-label="Speed">
        {[1, 2, 4].map((x) => <button key={x} aria-pressed={speed === x} onClick={() => setSpeed(x)}>×{x}</button>)}
      </div>
      <label className="scrub">
        <input type="range" min={0} max={end} value={hour} aria-label="Hour"
          onChange={(e) => { setPlaying(false); onHour(Number(e.target.value)); }} />
        <span className="ends"><span>T0</span><span>T+{end}h</span></span>
      </label>
      <dl className="readout">
        <div><dt>Time</dt><dd>T+{hour}h</dd></div>
        <div><dt>Distance</dt><dd>{distanceKm(drift.path[0], step).toFixed(1)} km</dd></div>
        {zone && <div><dt>Zone 90%</dt><dd>{area(zone.area90Km2)}</dd></div>}
      </dl>
    </div>
  );
}

/** Draws the satellite picture itself, or nothing when the server has no preview for it. */
function Picture({ image, bounds, opacity }: { image: SatImage; bounds: Bounds; opacity: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <ImageOverlay url={`/api/v1/images/${image.id}/preview`} bounds={bounds} opacity={opacity} eventHandlers={{ error: () => setFailed(true) }} />;
}

interface Props {
  image: SatImage | undefined;
  detections: Detection[];
  /** the shown pictures checked against AIS */
  checks: AisCheck[];
  selected: Detection | null;
  drift: Drift | null;
  hour: number;
  onHour: (hour: number) => void;
  onSelect: (d: Detection) => void;
  /** a ship's past, drawn as its track with what it did */
  history?: VesselHistory | null;
  /** picture: the satellite picture alone, without the street map under it */
  view?: 'map' | 'picture';
  /** the area shown, as minLon, minLat, maxLon, maxLat, after each move */
  onView?: (bbox: [number, number, number, number]) => void;
  /** a smaller map, beside other panels: the layer panel starts closed */
  compact?: boolean;
  /** a place to show instead of the whole track, as lat, lon */
  focusOn?: [number, number] | null;
}

/** Tells the page which area the map shows. */
function ViewReport({ onView }: { onView: (bbox: [number, number, number, number]) => void }) {
  const map = useMap();
  const latest = useRef(onView);
  latest.current = onView;
  useEffect(() => {
    const report = () => {
      const b = map.getBounds();
      latest.current([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    };
    report();
    map.on('moveend', report);
    return () => {
      map.off('moveend', report);
    };
  }, [map]);
  return null;
}

const TRACK_COLOR = '#7fd4ff';

export function MapView({ image, detections, checks, selected, drift, hour, onHour, onSelect, history, view = 'map', onView, compact = false, focusOn = null }: Props) {
  const box: Bounds | null = image ? [[image.bbox[1], image.bbox[0]], [image.bbox[3], image.bbox[2]]] : null;
  const route = drift?.path.map((s): [number, number] => [s.lat, s.lon]) ?? [];
  const step = drift?.path[hour];
  const zone = drift?.spread?.hours[hour];
  const cloud = drift?.spread?.hours.flatMap((h) => h.zone90.flat().map(([lon, lat]): [number, number] => [lat, lon])) ?? [];
  const here = selected && around([[selected.geometry.coordinates[1], selected.geometry.coordinates[0]]]);
  const track = history?.track.map((p): [number, number] => [p.lat, p.lon]) ?? [];
  // The picture alone fills the map; otherwise the place asked for, the ship's track, the drift, or what was found.
  const pictureFocus = view === 'picture' ? box : null;
  const focus = pictureFocus ?? (focusOn && around([focusOn])) ?? around(track) ?? around([...route, ...cloud]) ?? here ?? box ?? newestRegion(detections);

  const [layers, setLayers] = useLayers(compact);
  const [roomy, setRoomy] = useState<Set<string>>(new Set());
  const counts = [...detections.reduce((m, d) => m.set(d.properties.label, (m.get(d.properties.label) ?? 0) + 1), new Map<string, number>())];
  // The open one stays on the map even when its kind is switched off.
  const onMap = detections.filter((d) => d.id === selected?.id || !layers.hidden.includes(d.properties.label));
  const dark = new Set(checks.flatMap((c) => c.vessels.filter((v) => v.verdict === 'DARK').map((v) => v.detectionId)));
  const onAis = new Map(checks.flatMap((c) => c.vessels.filter((v) => v.ship).map((v) => [v.detectionId, v.ship!] as const)));
  const covered = checks.some((c) => c.covered);
  // one ship can be in several pictures, at a different place in each
  const ships = checks.flatMap((c) => c.ships.map((s) => ({ ...s, imageId: c.imageId, labelId: `ais-${c.imageId}-${s.mmsi}` })));
  const unseen = layers.ais ? ships.filter((s) => s.seen === 'NOT_SEEN').map((s) => ({ id: s.labelId, lat: s.lat, lon: s.lon })) : [];
  const where = new Map(detections.map((d) => [d.id, [d.geometry.coordinates[1], d.geometry.coordinates[0]] as [number, number]]));

  return (
    <div className="map-wrap">
    {/* No + and − buttons: the mouse wheel, a trackpad pinch or a double click zoom. Quarter steps, so that a picture
        or track fills the map rather than half of it at the next whole zoom down. */}
    <MapContainer center={[1.25, 103.85]} zoom={9} zoomSnap={0.25} zoomDelta={0.5} className="map" zoomControl={false} attributionControl={false}>
      {/* The OpenStreetMap credit must stay visible (its licence requires it); only Leaflet's own prefix goes. */}
      <AttributionControl position="bottomright" prefix={false} />
      <ScaleControl position="bottomright" imperial={false} />
      {view === 'map' && (
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          className="tiles"
        />
      )}
      {onView && <ViewReport onView={onView} />}
      {/* A ship that stayed put would otherwise fill the map with plain sea: show what is around it */}
      <Focus bounds={focus} left={layers.collapsed ? 40 : 270} bottom={drift ? 110 : 40} maxZoom={!pictureFocus && track.length > 0 ? 10 : 15} />
      <Room detections={onMap} others={unseen} selected={selected?.id} onChange={(next) => setRoomy((now) => (now.size === next.size && [...next].every((id) => now.has(id)) ? now : next))} />
      {image && box && (layers.picture || view === 'picture') && (
        <Picture key={image.id} image={image} bounds={box} opacity={view === 'picture' ? 1 : layers.opacity} />
      )}
      {box && <Rectangle bounds={box} pathOptions={{ color: '#8ea3bd', weight: 1, fill: false, dashArray: '4 4' }} interactive={false} />}

      {onMap.map((d) => {
        const [lon, lat] = d.geometry.coordinates;
        const active = d.id === selected?.id;
        const k = kind(d.properties.label);
        const { status } = d.properties;
        const faded = status === 'REJECTED';
        const ring = d.properties.outline?.map(([x, y]): [number, number] => [y, x]);
        // Leaflet only reads the style and icon it was created with, so state goes in the key.
        const isDark = dark.has(d.id);
        const ship = onAis.get(d.id);
        const label = layers.labels && roomy.has(d.id);
        const key = d.id + active + status + label + isDark + (ship?.mmsi ?? '');
        return (
          <Fragment key={d.id}>
            {ring && (
              <Polygon
                key={'shape' + key}
                positions={ring}
                pathOptions={{ color: k.color, weight: active ? 3 : 2, opacity: faded ? 0.4 : 1, fillColor: k.color, fillOpacity: faded ? 0.05 : 0.3 }}
                eventHandlers={{ click: () => onSelect(d) }}
              />
            )}
            <Marker key={'pin' + key} position={[lat, lon]} icon={pin(k, status, active, isDark ? 'dark' : ship)} opacity={faded ? 0.5 : 1} eventHandlers={{ click: () => onSelect(d) }}>
              <Tooltip permanent={label} direction="right" offset={[active ? 20 : 16, 0]} className="tag">
                {k.name} · {percent(d.properties.confidence)}
                {status === 'CONFIRMED' && ' ✓'}
                {status === 'REJECTED' && ' · false alarm'}
                {isDark && ' · no AIS'}
                {ship && ` · ${ship.name ?? `MMSI ${ship.mmsi}`}`}
              </Tooltip>
            </Marker>
          </Fragment>
        );
      })}

      {layers.ais && ships.map((s) => {
        const seenAt = s.detectionId ? where.get(s.detectionId) : undefined;
        const named = layers.labels && s.seen === 'NOT_SEEN' && roomy.has(s.labelId);
        return (
          <Fragment key={`${s.imageId}-${s.mmsi}`}>
            {seenAt && (
              <Polyline positions={[[s.lat, s.lon], seenAt]} pathOptions={{ color: '#e6edf5', weight: 1.5, dashArray: '2 4', opacity: 0.8 }} interactive={false} />
            )}
            <Marker key={`${s.mmsi}-${named}`} position={[s.lat, s.lon]} icon={aisIcon(s)} zIndexOffset={-100}>
              {/* An AIS ship the picture does not show is worth a look: it keeps its name on the map, where there is room. */}
              <Tooltip permanent={named} direction="right" offset={[10, 0]} className="tag">
                AIS · {s.name ?? `MMSI ${s.mmsi}`}{s.sogKn !== null && ` · ${s.sogKn.toFixed(1)} kn`}
                {s.seen && ` · ${SEEN_NOTE[s.seen]}`}
              </Tooltip>
            </Marker>
          </Fragment>
        );
      })}

      {history && (
        <>
          <Polyline positions={track} pathOptions={{ color: TRACK_COLOR, weight: 2.5, opacity: 0.9 }} interactive={false} />
          {track.length > 0 && <CircleMarker center={track[track.length - 1]} radius={5} pathOptions={{ color: '#ffffff', weight: 2, fillColor: TRACK_COLOR, fillOpacity: 1 }}>
            <Tooltip direction="right" offset={[8, 0]} className="tag">Last AIS · {history.name ?? `MMSI ${history.mmsi}`}</Tooltip>
          </CircleMarker>}
          {history.events.map((e) => (
            <CircleMarker key={e.id} center={[e.lat, e.lon]} radius={9} pathOptions={{ color: kind(e.kind).color, weight: 3, fillOpacity: 0.25 }}>
              <Tooltip permanent={layers.labels} direction="right" offset={[10, 0]} className="tag">{kind(e.kind).icon} {kind(e.kind).name} · {percent(e.confidence)}</Tooltip>
            </CircleMarker>
          ))}
          {(history.portCalls ?? []).map((c, i) => (
            <CircleMarker key={`port-${i}`} center={[c.lat, c.lon]} radius={7}
              pathOptions={{ color: kind('PORT_CALL').color, weight: 2, fillColor: kind('PORT_CALL').color, fillOpacity: 0.35 }}>
              <Tooltip permanent={layers.labels} direction="right" offset={[9, 0]} className="tag">⚓ {c.port}</Tooltip>
            </CircleMarker>
          ))}
          {history.sightings.map((s) => (
            <CircleMarker key={s.imageId} center={[s.aisLat, s.aisLon]} radius={6}
              pathOptions={{ color: s.status === 'SEEN' ? '#5be37d' : '#ff4d6d', weight: 2, dashArray: s.status === 'SEEN' ? undefined : '3 3', fillOpacity: 0 }}>
              <Tooltip direction="right" offset={[8, 0]} className="tag">🛰️ {s.note}</Tooltip>
            </CircleMarker>
          ))}
        </>
      )}

      {step && (
        <>
          {zone && layers.zones && (
            <>
              <Polygon positions={rings(zone.zone90)} pathOptions={{ color: ZONE_COLOR, weight: 1.5, dashArray: '5 5', fillColor: ZONE_COLOR, fillOpacity: 0.05 }} interactive={false} />
              <Polygon positions={rings(zone.zone50)} pathOptions={{ color: ZONE_COLOR, weight: 2, fillColor: ZONE_COLOR, fillOpacity: 0.1 }} interactive={false} />
            </>
          )}
          {zone && layers.cloud && <Cloud points={zone.points} />}
          {!zone && layers.zones && (
            <Circle center={[step.lat, step.lon]} radius={step.radiusKm * 1000} pathOptions={{ color: DRIFT_COLOR, weight: 1, fillOpacity: 0.15 }} interactive={false} />
          )}
          {layers.route && (
            <>
              <Polyline positions={route} pathOptions={{ color: DRIFT_COLOR, weight: 3, dashArray: '6 6' }} interactive={false} />
              <CircleMarker center={[step.lat, step.lon]} radius={6} pathOptions={{ color: '#ffffff', weight: 2, fillColor: DRIFT_COLOR, fillOpacity: 1 }} interactive={false} />
            </>
          )}
        </>
      )}
    </MapContainer>
    <LayerPanel layers={layers} onChange={setLayers} counts={counts} hasPicture={!!image && view === 'map'} hasSpread={step ? !!zone : null}
      aisShips={covered ? ships.length : null} dark={detections.filter((d) => dark.has(d.id)).length} />
    {drift && <Playback key={drift.id} drift={drift} hour={hour} onHour={onHour} />}
    </div>
  );
}
