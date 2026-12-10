import { useEffect, useState, type ReactNode } from 'react';
import { kind } from './kinds';

/** What the map draws. Kept in the browser, so it is the same after a reload. */
export interface Layers {
  picture: boolean;
  /** 0 to 1 */
  opacity: number;
  labels: boolean;
  /** object kinds switched off, by label */
  hidden: string[];
  route: boolean;
  cloud: boolean;
  zones: boolean;
  /** AIS ships where they were when the picture was taken */
  ais: boolean;
  collapsed: boolean;
}

const DEFAULT: Layers = { picture: true, opacity: 0.85, labels: true, hidden: [], route: true, cloud: true, zones: true, ais: true, collapsed: false };
const KEY = 'maritime.layers';

/** The layer choices, kept between visits; compact maps keep their own, starting with the panel closed. */
export function useLayers(compact = false) {
  const key = compact ? `${KEY}.compact` : KEY;
  const start = compact ? { ...DEFAULT, collapsed: true } : DEFAULT;
  const [layers, setLayers] = useState<Layers>(() => {
    try {
      return { ...start, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
    } catch {
      return start;
    }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(layers)), [key, layers]);
  const change = (patch: Partial<Layers>) => setLayers((old) => ({ ...old, ...patch }));
  return [layers, change] as const;
}

const Eye = ({ on }: { on: boolean }) => (
  <svg className="eye" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" />
    {on ? <circle cx="8" cy="8" r="2" /> : <path d="M2.5 13.5l11-11" />}
  </svg>
);

/** One row: what the layer looks like, its name, and an eye to show or hide it. */
function Row({ on, onToggle, swatch, children }: { on: boolean; onToggle: () => void; swatch: ReactNode; children: ReactNode }) {
  return (
    <button className="layer" aria-pressed={on} onClick={onToggle}>
      {swatch}
      <span className="layer-name">{children}</span>
      <Eye on={on} />
    </button>
  );
}

interface Props {
  layers: Layers;
  onChange: (patch: Partial<Layers>) => void;
  /** labels of the objects on the map, with how many of each */
  counts: [string, number][];
  hasPicture: boolean;
  /** null when no drift is shown; false for an old one drawn without its runs */
  hasSpread: boolean | null;
  /** AIS ships in the shown pictures, or null when no AIS data reaches them */
  aisShips: number | null;
  /** vessels in the pictures with no AIS signal */
  dark: number;
}

/** Shows and hides what the map draws; it is also the map's legend. */
export function LayerPanel({ layers, onChange, counts, hasPicture, hasSpread, aisShips, dark }: Props) {
  if (layers.collapsed) {
    return (
      <button className="layers-open" onClick={() => onChange({ collapsed: false })} aria-expanded="false">
        <LayersIcon /> Layers
      </button>
    );
  }
  const toggleKind = (label: string) =>
    onChange({ hidden: layers.hidden.includes(label) ? layers.hidden.filter((l) => l !== label) : [...layers.hidden, label] });

  return (
    <section className="layers" aria-label="Map layers">
      <header>
        <LayersIcon /> <strong>Layers</strong>
        <button className="link" onClick={() => onChange({ collapsed: true })} aria-expanded="true">Hide</button>
      </header>

      {hasPicture && (
        <>
          <Row on={layers.picture} onToggle={() => onChange({ picture: !layers.picture })} swatch={<span className="swatch picture" />}>
            Satellite picture
          </Row>
          {layers.picture && (
            <label className="opacity">
              <span>Opacity {Math.round(layers.opacity * 100)}%</span>
              <input type="range" min="0.1" max="1" step="0.05" value={layers.opacity}
                onChange={(e) => onChange({ opacity: Number(e.target.value) })} />
            </label>
          )}
        </>
      )}
      <Row on={layers.labels} onToggle={() => onChange({ labels: !layers.labels })} swatch={<span className="swatch label">Aa</span>}>
        Names on the map
      </Row>

      {counts.length > 0 && <h4>Objects</h4>}
      {counts.map(([label, n]) => {
        const k = kind(label);
        return (
          <Row key={label} on={!layers.hidden.includes(label)} onToggle={() => toggleKind(label)}
            swatch={<span className="swatch" style={{ background: k.color }} />}>
            {k.icon} {k.name} <span className="count">{n}</span>
          </Row>
        );
      })}

      {aisShips !== null && (
        <>
          <h4>AIS</h4>
          <Row on={layers.ais} onToggle={() => onChange({ ais: !layers.ais })} swatch={<ShipIcon />}>
            AIS ships <span className="count">{aisShips}</span>
          </Row>
          {dark > 0 && (
            <p className="layer-note"><span className="dark-key" aria-hidden="true" /> Vessel with no AIS signal <span className="count">{dark}</span></p>
          )}
        </>
      )}

      {hasSpread !== null && (
        <>
          <h4>Drift</h4>
          <Row on={layers.route} onToggle={() => onChange({ route: !layers.route })} swatch={<span className="swatch line" />}>
            Most likely route
          </Row>
          {hasSpread && (
            <Row on={layers.cloud} onToggle={() => onChange({ cloud: !layers.cloud })} swatch={<span className="swatch heat" />}>
              Possible positions
            </Row>
          )}
          <Row on={layers.zones} onToggle={() => onChange({ zones: !layers.zones })} swatch={<span className="swatch zone" />}>
            {hasSpread ? <>Search zones <span className="count">50 · 90%</span></> : 'Search circle'}
          </Row>
        </>
      )}
    </section>
  );
}

/** An AIS ship: an arrow pointing where it is going. */
export function ShipIcon({ toward = 0, className = 'swatch ship' }: { toward?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${toward}deg)` }}>
      <path d="M8 1.5 12.5 14 8 11.5 3.5 14z" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg className="layers-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.5 15 5 8 8.5 1 5z" />
      <path d="M1 8l7 3.5L15 8M1 11l7 3.5 7-3.5" fill="none" />
    </svg>
  );
}
