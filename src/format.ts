export const pretty = (label: string) => (label.charAt(0).toUpperCase() + label.slice(1)).replaceAll('_', ' ');
export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const utc = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC';
export const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`);
export const position = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(4)}° ${lon < 0 ? 'W' : 'E'}`;
export const area = (km2: number) => `${km2 < 10 ? km2.toFixed(1) : Math.round(km2).toLocaleString('en')} km²`;
/** Great-circle distance between two points, in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const isMock = (model: string) => model.startsWith('mock');
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const SENSOR_WORD: Record<string, string> = { SAR: 'Radar', EO: 'Optical', THERMAL: 'Thermal' };
/** SAR, EO, THERMAL as a reader says them. */
export const sensorWord = (sensor: string) => SENSOR_WORD[sensor] ?? sensor;

/**
 * A picture as a person names it: what kind, which satellite, when and where, e.g.
 * "Radar · Sentinel-1D · 2026-12-06 16:53 UTC · 57.72° N, 10.70° E". An uploaded file without a known satellite keeps
 * its file name, which is all there is to tell it by.
 */
export function pictureName(i: { sensor: string; provider: string | null; capturedAt: string; filename: string; bbox: number[] }) {
  const satellite = i.provider?.split(' (')[0];
  const [minLon, minLat, maxLon, maxLat] = i.bbox;
  const lat = (minLat + maxLat) / 2;
  const lon = (minLon + maxLon) / 2;
  const where = `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
  return [sensorWord(i.sensor), satellite ?? i.filename, utc(i.capturedAt), where].join(' · ');
}
