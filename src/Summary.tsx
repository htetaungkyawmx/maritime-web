import { useEffect, useState } from 'react';
import type { AisCheck, Alert, Detection, SatImage } from './api';
import { area, utc, sensorWord } from './format';
import { kind } from './kinds';

/** Kinds that may have people on or in them, so someone must go and look. */
const RESCUE = ['person', 'life_raft', 'capsized_boat'];
const METRES_PER_DEGREE = 111_195;

/** Area inside an outline of [lon, lat] points, in km², flat-earth: fine for a slick a few km across. */
export function outlineKm2(ring: [number, number][]) {
  const scale = Math.cos((ring[0][1] * Math.PI) / 180);
  let twice = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    twice += ring[j][0] * scale * ring[i][1] - ring[i][0] * scale * ring[j][1];
  }
  return (Math.abs(twice) / 2) * METRES_PER_DEGREE ** 2 / 1e6;
}

function ago(iso: string, now: number) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

/** Re-renders once a minute, so "3 h ago" stays true while the page is open. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="tile">
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {children && <div className="tile-note">{children}</div>}
    </div>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

interface Props {
  /** what the map shows: the chosen picture and minimum confidence */
  detections: Detection[];
  alerts: Alert[];
  /** the chosen picture, or every picture when none is chosen */
  images: SatImage[];
  /** those pictures checked against AIS */
  checks: AisCheck[];
}

/** Headline numbers for whoever is on watch. They count what the map shows; false alarms are left out. */
export function Summary({ detections, alerts, images, checks }: Props) {
  const now = useNow();
  const live = detections.filter((d) => d.properties.status !== 'REJECTED');

  const high = alerts.filter((a) => a.severity === 'HIGH').length;

  const rescue = live.filter((d) => RESCUE.includes(d.properties.label));
  const byKind = RESCUE.map((label) => [label, rescue.filter((d) => d.properties.label === label).length] as const)
    .filter(([, n]) => n > 0);

  const slicks = live.filter((d) => d.properties.label === 'oil_spill');
  const slickKm2 = slicks.reduce((sum, d) => sum + (d.properties.outline ? outlineKm2(d.properties.outline) : 0), 0);

  const reviewed = detections.filter((d) => d.properties.status !== 'UNVERIFIED');
  const confirmed = reviewed.filter((d) => d.properties.status === 'CONFIRMED').length;

  const shown = new Set(live.map((d) => d.id));
  const vessels = checks.flatMap((c) => c.vessels).filter((v) => shown.has(v.detectionId));
  const dark = vessels.filter((v) => v.verdict === 'DARK').length;
  const onAis = vessels.filter((v) => v.verdict === 'MATCHED').length;
  const checked = vessels.filter((v) => v.verdict !== 'NO_AIS_DATA').length;

  const latest = images.reduce<SatImage | null>((a, b) => (!a || b.capturedAt > a.capturedAt ? b : a), null);

  return (
    <section className="summary" aria-label="Summary">
      <Tile label="Open alerts" value={String(alerts.length)}>
        {high > 0 ? (
          <><span className="status critical" aria-hidden="true">▲</span>{high} high · {alerts.length - high} medium</>
        ) : (
          'None high'
        )}
      </Tile>

      <Tile label="May need rescue" value={String(rescue.length)}>
        {byKind.length === 0
          ? 'Nothing found'
          : byKind.map(([label, n], i) => (
              <span key={label}>
                {i > 0 && ' · '}
                <span className="dot" style={{ background: kind(label).color }} aria-hidden="true" />
                {plural(n, kind(label).name.toLowerCase())}
              </span>
            ))}
      </Tile>

      <Tile label="Oil on the water" value={slicks.length ? area(slickKm2) : '–'}>
        {slicks.length ? plural(slicks.length, 'slick') : 'No slick found'}
      </Tile>

      <Tile label="Ships with no AIS" value={checked ? String(dark) : '–'}>
        {checked === 0 ? (
          vessels.length ? 'No AIS data loaded' : 'No ships found'
        ) : (
          <>
            {dark > 0 && <span className="status serious" aria-hidden="true">▲</span>}
            {onAis} of {checked} ship{checked === 1 ? '' : 's'} on AIS
          </>
        )}
      </Tile>

      <Tile label="Checked by an operator" value={`${reviewed.length} of ${detections.length}`}>
        <span className="meter" role="img" aria-label={`${reviewed.length} of ${detections.length} checked`}>
          <span style={{ width: `${detections.length ? (100 * reviewed.length) / detections.length : 0}%` }} />
        </span>
        {confirmed} confirmed · {reviewed.length - confirmed} false alarm{reviewed.length - confirmed === 1 ? '' : 's'}
      </Tile>

      <Tile label="Latest picture" value={latest ? ago(latest.capturedAt, now) : '–'}>
        {latest ? `${sensorWord(latest.sensor)} · ${utc(latest.capturedAt)}` : 'No pictures yet'}
      </Tile>
    </section>
  );
}
