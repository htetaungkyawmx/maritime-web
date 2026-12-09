export type Sensor = 'EO' | 'SAR' | 'THERMAL';
export type Status = 'UNVERIFIED' | 'CONFIRMED' | 'REJECTED';

export interface SatImage {
  id: string;
  filename: string;
  sensor: Sensor;
  provider: string | null;
  capturedAt: string;
  /** minLon, minLat, maxLon, maxLat */
  bbox: [number, number, number, number];
}

export interface Explanation {
  summary: string;
  factors: { name: string; value: string }[];
}

export interface Detection {
  id: string;
  /** GeoJSON order: longitude first */
  geometry: { coordinates: [number, number] };
  properties: {
    imageId: string;
    label: string;
    confidence: number;
    explanation: Explanation;
    model: string;
    status: Status;
    reviewedBy: string | null;
    reviewNote: string | null;
    capturedAt: string;
    /** The shape found, as [lon, lat] corners, or null */
    outline: [number, number][] | null;
  };
}

export interface Job {
  id: string;
  type: 'DETECT' | 'SEARCH';
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  queryText: string | null;
  error: string | null;
  processingMs: number | null;
}

export interface DriftStep {
  hour: number;
  time: string;
  lat: number;
  lon: number;
  radiusKm: number;
  confidence: number;
}

/** Where many varied runs of the drift are at one hour. Coordinates are [lon, lat]. */
export interface SpreadHour {
  hour: number;
  /** smallest area holding half of the runs; zone50 outlines it (a ring inside another is a hole) */
  area50Km2: number;
  area90Km2: number;
  /** share of the runs that have reached land by this hour */
  ashoreShare: number;
  zone50: number[][][];
  zone90: number[][][];
  points: [number, number][];
}

export interface Spread {
  runs: number;
  hours: SpreadHour[];
}

export interface Drift {
  id: string;
  detectionId: string;
  hours: number;
  confidence: number;
  /** hour by which it has reached land, or null if it stays at sea */
  ashoreHour: number | null;
  conditionsSource: string;
  model: string;
  explanation: Explanation;
  path: DriftStep[];
  /** null for predictions made before the runs were added */
  spread: Spread | null;
}

/** Leave out wind and current to have the server look them up. */
export interface DriftInput {
  hours: number;
  windSpeedMps?: number;
  windFromDeg?: number;
  currentSpeedMps?: number;
  currentTowardDeg?: number;
}

/** Wind, waves, current and temperatures at one place and hour; null where the service has no data. */
export interface SeaState {
  hour: string;
  windSpeedMps: number | null;
  windGustMps: number | null;
  /** wind and waves are named by where they come FROM, current by where it goes */
  windFromDeg: number | null;
  airTempC: number | null;
  visibilityM: number | null;
  waveHeightM: number | null;
  wavePeriodS: number | null;
  waveFromDeg: number | null;
  currentSpeedMps: number | null;
  currentTowardDeg: number | null;
  waterTempC: number | null;
  source: string;
}

/** An AIS ship where it was when the picture was taken. */
export interface AisShip {
  mmsi: number;
  name: string | null;
  type: string | null;
  lat: number;
  lon: number;
  sogKn: number | null;
  /** the direction it moves in, degrees from north */
  cogDeg: number | null;
  reportAt: string;
  /** how the position was worked out, in words */
  how: string;
  toleranceM: number;
  /** the vessel in the picture it matches, if any */
  detectionId: string | null;
  /** NOT_SEEN: AIS says a ship is here but the picture shows none; NEAR_SHORE: in port, where the detector does not look */
  seen: 'MATCHED' | 'NOT_SEEN' | 'NEAR_SHORE' | null;
}

export interface VesselCheck {
  detectionId: string;
  /** DARK: no AIS ship explains it; NO_AIS_DATA: nothing loaded to check against */
  verdict: 'MATCHED' | 'DARK' | 'NO_AIS_DATA';
  ship: AisShip | null;
  distanceM: number | null;
  explanation: string;
}

export interface AisCheck {
  imageId: string;
  capturedAt: string;
  covered: boolean;
  coverage: string;
  vessels: VesselCheck[];
  ships: AisShip[];
}

export interface AisImport {
  id: string;
  filename: string;
  positions: number;
  /** only known right after loading */
  duplicates: number | null;
  skipped: number;
  ships: number;
  firstAt: string | null;
  lastAt: string | null;
  importedBy: string;
  createdAt: string;
}

/** A real Sentinel-1 radar picture that covers the chosen area. */
export interface Scene {
  id: string;
  capturedAt: string;
  satellite: string;
  orbit: string | null;
  relativeOrbit: number | null;
  polarisations: string[];
  coverPct: number;
  /** set when this area of the picture is already in the dashboard */
  importedImageId: string | null;
  credit: string;
}

export interface Alert {
  id: string;
  detectionId: string;
  severity: 'HIGH' | 'MEDIUM';
  /** DARK_VESSEL: a ship that does not report itself over AIS */
  kind: 'HAZARD' | 'DARK_VESSEL';
  message: string;
  label: string;
  confidence: number;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

export interface Report {
  generatedAt: string;
  containsMockData: boolean;
  image: SatImage;
  jobs: Job[];
  detections: { features: Detection[] };
  drift: Drift[];
  alerts: Alert[];
}

export interface Metrics {
  processing: { jobs: number; averageMs: number | null; p95Ms: number | null };
  bySensor: { sensor: Sensor; detections: number; confirmed: number; rejected: number; falseAlarmRate: number | null }[];
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const SESSION_EXPIRED = 'session-expired';

function cookie(name: string) {
  return document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = cookie('XSRF-TOKEN');
  if (method !== 'GET' && token) headers['X-XSRF-TOKEN'] = token;

  let payload: BodyInit | undefined;
  if (body instanceof FormData || body instanceof URLSearchParams) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch('/api/v1' + path, { method, headers, body: payload });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(SESSION_EXPIRED));
    const problem = await res.json().catch(() => null);
    throw new ApiError(res.status, problem?.detail ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const me = () => request<{ username: string }>('GET', '/auth/me');

export const api = {
  me,
  async login(username: string, password: string) {
    if (!cookie('XSRF-TOKEN')) await me().catch(() => {});
    await request<void>('POST', '/auth/login', new URLSearchParams({ username, password }));
    return me(); // logging in replaces the CSRF token; this fetches the new one
  },
  logout: () => request<void>('POST', '/auth/logout'),

  images: () => request<SatImage[]>('GET', '/images'),
  upload: (form: FormData) => request<SatImage>('POST', '/images', form),
  aisCheck: (imageId: string) => request<AisCheck>('GET', `/images/${imageId}/ais`),
  loadAis: (form: FormData) => request<AisImport>('POST', '/ais', form),
  aisImports: () => request<AisImport[]>('GET', '/ais'),
  danishAis: (imageId: string) => request<AisImport[]>('POST', `/images/${imageId}/ais/danish`),
  scenes: (bbox: number[], days: number) => request<Scene[]>('GET', `/sentinel/scenes?bbox=${bbox.join(',')}&days=${days}`),
  importScene: (sceneId: string, bbox: number[]) =>
    request<SatImage>('POST', '/sentinel/imports', { sceneId, minLon: bbox[0], minLat: bbox[1], maxLon: bbox[2], maxLat: bbox[3] }),
  analyse: (imageId: string) => request<Job>('POST', '/jobs', { imageId }),
  search: (form: FormData) => request<Job>('POST', '/searches', form),

  /** Waits for a background job and throws if it failed. */
  async finished(job: Job) {
    for (let attempt = 0; attempt < 600; attempt++) {
      const now = await request<Job>('GET', `/jobs/${job.id}`);
      if (now.status === 'SUCCEEDED') return now;
      if (now.status === 'FAILED') throw new Error(now.error ?? 'Analysis failed');
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('Analysis is taking too long. Check again later.');
  },

  detections: (imageId: string) =>
    request<{ features: Detection[] }>('GET', `/detections?limit=1000${imageId && `&imageId=${imageId}`}`).then((r) => r.features),
  detection: (id: string) => request<Detection>('GET', `/detections/${id}`),
  review: (id: string, status: Status, note: string) => request<Detection>('PATCH', `/detections/${id}`, { status, note: note || null }),
  predictDrift: (id: string, input: DriftInput) => request<Drift>('POST', `/detections/${id}/drift`, input),
  driftHistory: (id: string) => request<Drift[]>('GET', `/detections/${id}/drift`),
  /** at: an ISO time or 'now'; by default when the picture was taken */
  sea: (id: string, at?: string) => request<SeaState>('GET', `/detections/${id}/sea${at ? `?at=${encodeURIComponent(at)}` : ''}`),

  openAlerts: () => request<Alert[]>('GET', '/alerts?unacknowledged=true'),
  acknowledge: (id: string) => request<Alert>('POST', `/alerts/${id}/ack`),
  report: (imageId: string) => request<Report>('GET', `/reports/${imageId}`),
  metrics: () => request<Metrics>('GET', '/metrics'),
};
