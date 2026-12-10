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

/** sentinel-1 radar, sentinel-2 optical, landsat thermal */
export type Satellite = 'sentinel-1' | 'sentinel-2' | 'landsat';

/** A real satellite picture that covers the chosen area. */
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
  mission: Satellite;
  /** cloud over the whole scene, for optical and thermal pictures */
  cloudPct: number | null;
}

export interface Alert {
  id: string;
  /** what was seen in a picture; null for SUSPICIOUS alerts */
  detectionId: string | null;
  /** the behaviour in a ship's track, for SUSPICIOUS alerts */
  eventId: string | null;
  mmsi: number | null;
  severity: 'HIGH' | 'MEDIUM';
  /** DARK_VESSEL: a ship that does not report itself over AIS; SUSPICIOUS: behaviour in a ship's AIS track */
  kind: 'HAZARD' | 'DARK_VESSEL' | 'SUSPICIOUS';
  message: string;
  label: string;
  confidence: number;
  createdAt: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

export type EventKind = 'AIS_GAP' | 'LOITERING' | 'MEETING' | 'POSITION_JUMP' | 'IDENTITY_CHANGE';

/** Behaviour in a ship's AIS track worth a second look, with the reasons. */
export interface VesselEvent {
  id: string;
  kind: EventKind;
  mmsi: number;
  /** the other ship, for meetings */
  otherMmsi: number | null;
  name: string | null;
  startedAt: string;
  endedAt: string;
  lat: number;
  lon: number;
  confidence: number;
  explanation: { summary: string; factors: { name: string; value: string }[] };
}

export interface VesselSighting {
  imageId: string;
  capturedAt: string;
  satellite: string;
  sensor: string;
  /** SEEN: a ship where its AIS put it; NOT_SEEN: the picture shows none there */
  status: 'SEEN' | 'NOT_SEEN';
  detectionId: string | null;
  metres: number | null;
  aisLat: number;
  aisLon: number;
  note: string;
}

/** One ship's past: its AIS track, what it did that is worth a look, and the satellite pictures that show it. */
export interface PortCall {
  port: string;
  /** where the name comes from: a GeoNames harbour, a UN/LOCODE port or, failing both, the nearest town */
  source: 'HARBOUR' | 'PORT' | 'TOWN';
  lat: number;
  lon: number;
  arrived: string;
  left: string;
  /** already there at its first report here, so it arrived earlier */
  fromStart: boolean;
  /** still there at its last report here */
  toEnd: boolean;
}

export interface VesselHistory {
  mmsi: number;
  name: string | null;
  kind: string | null;
  reports: number;
  first: string;
  last: string;
  track: { lon: number; lat: number; at: string; sogKn: number | null }[];
  events: VesselEvent[];
  /** stopped at the coast next to a known harbour, port or town; a part of what it did, not a finding */
  portCalls: PortCall[];
  sightings: VesselSighting[];
  timeline: { at: string; what: string; text: string }[];
  /** how strongly its behaviour calls for a closer look, and why */
  risk: Risk;
  /** a written account of all of it, made only from what was found */
  summary: string;
  /** the findings an alert has been raised for */
  alerted: string[];
}

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';

/** Each kind of finding adds weight × confidence (the strongest of each kind only); kinds combine as independent signs. */
export interface Risk {
  score: number;
  level: RiskLevel;
  parts: { kind: EventKind; eventId: string; weight: number; confidence: number; score: number; why: string }[];
}

/** A ship in the loaded AIS, most worth a look first. */
export interface VesselSummary {
  mmsi: number;
  name: string | null;
  kind: string | null;
  reports: number;
  first: string;
  last: string;
  events: number;
  risk: number;
  level: RiskLevel;
}

export interface VesselAnalysis {
  ships: number;
  reports: number;
  found: Record<string, number>;
  added: number;
  from: string | null;
  to: string | null;
}

/** An IAMSAR-style search plan for one hour of a drift prediction. */
export interface SearchPlan {
  hour: number;
  time: string;
  datumLat: number;
  datumLon: number;
  driftNm: number;
  driftTowardDeg: number;
  eNm: number;
  factor: number;
  radiusNm: number;
  rectangleLengthNm: number | null;
  rectangleWidthNm: number | null;
  pattern: string;
  explanation: Explanation;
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

export type Role = 'ADMIN' | 'OPERATOR';

export interface Me {
  username: string;
  role: Role;
}

export interface UserAccount {
  username: string;
  role: Role;
  createdAt: string;
}

/** A new or reset password, shown this once. */
export interface NewPassword {
  username: string;
  role: Role;
  password: string;
}

const me = () => request<Me>('GET', '/auth/me');

export const api = {
  me,
  async login(username: string, password: string) {
    if (!cookie('XSRF-TOKEN')) await me().catch(() => {});
    await request<void>('POST', '/auth/login', new URLSearchParams({ username, password }));
    return me(); // logging in replaces the CSRF token; this fetches the new one
  },
  logout: () => request<void>('POST', '/auth/logout'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>('POST', '/auth/password', { currentPassword, newPassword }),
  users: () => request<UserAccount[]>('GET', '/users'),
  addUser: (username: string, role: Role) => request<NewPassword>('POST', '/users', { username, role }),
  resetPassword: (username: string) => request<NewPassword>('POST', `/users/${encodeURIComponent(username)}/password`),
  removeUser: (username: string) => request<void>('DELETE', `/users/${encodeURIComponent(username)}`),

  images: () => request<SatImage[]>('GET', '/images'),
  upload: (form: FormData) => request<SatImage>('POST', '/images', form),
  aisCheck: (imageId: string) => request<AisCheck>('GET', `/images/${imageId}/ais`),
  loadAis: (form: FormData) => request<AisImport>('POST', '/ais', form),
  aisImports: () => request<AisImport[]>('GET', '/ais'),
  danishAis: (imageId: string) => request<AisImport[]>('POST', `/images/${imageId}/ais/danish`),
  /** A whole UTC day of real Danish AIS in one area (each side 100 km at most); downloads about 600 MB. */
  danishDay: (body: { day: string; minLon: number; minLat: number; maxLon: number; maxLat: number }) =>
    request<AisImport>('POST', '/ais/danish', body),
  scenes: (bbox: number[], days: number, satellite: Satellite = 'sentinel-1') =>
    request<Scene[]>('GET', `/sentinel/scenes?bbox=${bbox.join(',')}&days=${days}&satellite=${satellite}`),
  importScene: (sceneId: string, bbox: number[], satellite: Satellite = 'sentinel-1') =>
    request<SatImage>('POST', '/sentinel/imports', { sceneId, minLon: bbox[0], minLat: bbox[1], maxLon: bbox[2], maxLat: bbox[3], satellite }),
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
  searchPlan: (detectionId: string, driftId: string, hour: number) =>
    request<SearchPlan>('GET', `/detections/${detectionId}/drift/${driftId}/search-area?hour=${hour}`),
  vesselEvents: () => request<VesselEvent[]>('GET', '/vessels/events'),
  vesselHistory: (mmsi: number) => request<VesselHistory>('GET', `/vessels/${mmsi}`),
  vessels: () => request<VesselSummary[]>('GET', '/vessels'),
  /** an analyst's alert for a finding, however sure it is; nothing happens if one exists */
  raiseAlert: (eventId: string) => request<void>('POST', `/vessels/events/${eventId}/alert`, {}),
  analyseVessels: () => request<VesselAnalysis>('POST', '/vessels/analyses', {}),
  acknowledge: (id: string) => request<Alert>('POST', `/alerts/${id}/ack`),
  report: (imageId: string) => request<Report>('GET', `/reports/${imageId}`),
  metrics: () => request<Metrics>('GET', '/metrics'),
};
