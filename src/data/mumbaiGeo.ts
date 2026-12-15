export interface SvgPoint {
  x: number;
  y: number;
}

export type TrafficLevel = 'clear' | 'moderate' | 'heavy';

export interface RouteSegment {
  d: string;
  traffic: TrafficLevel;
}

export interface ArterialRoad {
  id: string;
  name: string;
  status: string;
  kind: 'arterial' | 'coastal' | 'connector';
  d: string;
}

export interface OriginLocation {
  id: 'powai' | 'bhandup' | 'iit-gate';
  label: string;
  shortLabel: string;
  point: SvgPoint;
  labelOffset: { dx: number; dy: number; anchor: 'start' | 'end' };
}

export interface HospitalNodeMeta {
  point: SvgPoint;
  labelOffset: { dx: number; dy: number; anchor: 'start' | 'end' };
  shortName: string;
}

export const MAP_WIDTH = 420;
export const MAP_HEIGHT = 680;

// Accurate Mumbai Peninsula (Salsette Island + Trombay + Island City to Colaba)
export const MUMBAI_PENINSULA_PATH =
  'M 136,52 L 186,36 L 252,24 L 300,38 L 292,85 L 290,125 L 280,185 L 274,240 L 272,315 L 274,365 L 288,396 L 266,428 L 236,412 L 214,442 L 202,495 L 186,545 L 174,595 L 166,628 L 152,650 L 144,610 L 144,572 L 155,550 L 140,525 L 148,492 L 150,462 L 143,428 L 164,386 L 146,366 L 148,305 L 140,245 L 132,180 L 138,125 Z';

// Powai & Vihar Lakes in central Salsette
export const POWAI_LAKE_PATH =
  'M 204,186 Q 214,180 222,188 Q 220,198 208,197 Q 199,193 204,186 Z';

export const VIHAR_LAKE_PATH =
  'M 196,142 Q 208,136 216,146 Q 212,158 198,156 Q 190,150 196,142 Z';

// Navi Mumbai / Thane Creek Mainland Hint
export const NAVI_MUMBAI_PATH =
  'M 342,20 L 420,20 L 420,560 L 352,540 L 340,480 L 356,430 L 336,360 L 344,240 L 332,120 Z';

export const ARTERIAL_ROADS: ArterialRoad[] = [
  {
    id: 'weh',
    name: 'Western Express Highway (WEH)',
    status: 'Heavy Traffic · 28 km/h',
    kind: 'arterial',
    d: 'M 176,42 L 168,165 L 170,275 L 168,365',
  },
  {
    id: 'eeh',
    name: 'Eastern Express Highway (EEH)',
    status: 'Moderate · 45 km/h',
    kind: 'arterial',
    d: 'M 284,48 L 270,155 L 256,265 L 222,368 L 198,448',
  },
  {
    id: 'coastal',
    name: 'Coastal Road & Bandra-Worli Sea Link',
    status: 'Clear · 72 km/h',
    kind: 'coastal',
    d: 'M 152,368 Q 126,412 142,456 T 146,568',
  },
  {
    id: 'jvlr',
    name: 'JVLR (Jogeshwari–Vikhroli Link Rd)',
    status: 'Congested · 19 km/h',
    kind: 'connector',
    d: 'M 168,195 L 272,202',
  },
  {
    id: 'sclr',
    name: 'Santacruz–Chembur Link Rd (SCLR)',
    status: 'Moderate · 34 km/h',
    kind: 'connector',
    d: 'M 169,318 L 250,322',
  },
  {
    id: 'mthl',
    name: 'Atal Setu (MTHL)',
    status: 'Fast · 85 km/h',
    kind: 'coastal',
    d: 'M 212,448 L 352,472',
  },
  {
    id: 'sobo',
    name: 'South Mumbai Eastern Freeway',
    status: 'Clear · 56 km/h',
    kind: 'arterial',
    d: 'M 210,376 L 192,462 L 172,568 L 156,634',
  },
];

export const LANDMARK_NODES: {
  label: string;
  x: number;
  y: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'end';
}[] = [
  { label: 'Borivali', x: 174, y: 66, lx: 166, ly: 69, anchor: 'end' },
  { label: 'Andheri', x: 168, y: 222, lx: 160, ly: 225, anchor: 'end' },
  { label: 'Vikhroli', x: 266, y: 242, lx: 274, ly: 245, anchor: 'start' },
  { label: 'Sewri', x: 212, y: 448, lx: 220, ly: 452, anchor: 'start' },
  { label: 'Colaba', x: 152, y: 644, lx: 162, ly: 648, anchor: 'start' },
];

export const INCIDENT_ORIGINS: Record<OriginLocation['id'], OriginLocation> = {
  powai: {
    id: 'powai',
    label: 'Powai (Hiranandani Gardens)',
    shortLabel: 'Powai Origin',
    point: { x: 220, y: 206 },
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
  },
  bhandup: {
    id: 'bhandup',
    label: 'Bhandup (LBS Marg)',
    shortLabel: 'Bhandup Origin',
    point: { x: 258, y: 160 },
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
  },
  'iit-gate': {
    id: 'iit-gate',
    label: 'IIT Bombay Main Gate (JVLR)',
    shortLabel: 'IIT Gate Origin',
    point: { x: 220, y: 206 },
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
  },
};

export const HOSPITAL_NODES: Record<string, HospitalNodeMeta> = {
  H1: {
    shortName: 'Hiranandani',
    point: { x: 234, y: 198 },
    labelOffset: { dx: 10, dy: -2, anchor: 'start' },
  },
  H2: {
    shortName: 'Fortis Mulund',
    point: { x: 272, y: 114 },
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
  },
  H3: {
    shortName: 'Jupiter Thane',
    point: { x: 288, y: 56 },
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
  },
  H4: {
    shortName: 'Sion LTMGH',
    point: { x: 214, y: 376 },
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
  },
  H5: {
    shortName: 'KEM Parel',
    point: { x: 190, y: 454 },
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
  },
  H6: {
    shortName: 'Lilavati Bandra',
    point: { x: 158, y: 362 },
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
  },
};

export function detectOriginFromTranscript(transcript: string): OriginLocation {
  const lower = (transcript || '').toLowerCase();
  if (/bhandup|lbs/.test(lower)) return INCIDENT_ORIGINS.bhandup;
  if (/iit|main gate|cyclist/.test(lower)) return INCIDENT_ORIGINS['iit-gate'];
  return INCIDENT_ORIGINS.powai;
}

function buildPolylineD(points: SvgPoint[]): string {
  if (points.length === 0) return '';
  return points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ');
}

export function interpolatePointOnWaypoints(
  waypoints: SvgPoint[],
  progress: number
): { point: SvgPoint; angleDeg: number } {
  if (waypoints.length === 0) {
    return { point: { x: 220, y: 206 }, angleDeg: 0 };
  }
  if (waypoints.length === 1) {
    return { point: waypoints[0], angleDeg: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const segLens: number[] = [];
  let totalLen = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const dx = waypoints[i + 1].x - waypoints[i].x;
    const dy = waypoints[i + 1].y - waypoints[i].y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }

  if (totalLen <= 0.001) {
    return { point: waypoints[0], angleDeg: 0 };
  }

  let targetDist = clamped * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const segLen = segLens[i];
    if (targetDist <= segLen || i === segLens.length - 1) {
      const t = segLen > 0 ? Math.min(1, Math.max(0, targetDist / segLen)) : 0;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      return {
        point: {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        },
        angleDeg,
      };
    }
    targetDist -= segLen;
  }

  const last = waypoints[waypoints.length - 1];
  return { point: last, angleDeg: 0 };
}

export function buildSimulatedRoute(
  origin: OriginLocation,
  hospitalId: string | null,
  etaMinutes: number | null
): {
  waypoints: SvgPoint[];
  fullPathD: string;
  segments: RouteSegment[];
  trafficNote: string;
} {
  const start = origin.point;
  if (!hospitalId || !HOSPITAL_NODES[hospitalId]) {
    return {
      waypoints: [start],
      fullPathD: `M ${start.x},${start.y}`,
      segments: [],
      trafficNote: 'Awaiting compatible facility assignment.',
    };
  }

  const end = HOSPITAL_NODES[hospitalId].point;
  let waypoints: SvgPoint[] = [start, end];
  let levels: TrafficLevel[] = ['clear'];
  let trafficNote = `Corridor telemetry active (${etaMinutes ?? '--'} min ETA).`;

  if (hospitalId === 'H1') {
    const mid = { x: Math.round((start.x + end.x) / 2), y: Math.round((start.y + end.y) / 2) };
    waypoints = [start, mid, end];
    levels = ['clear', 'clear'];
    trafficNote = `JVLR local approach clear (${etaMinutes ?? 6} min ETA).`;
  } else if (hospitalId === 'H2') {
    waypoints =
      origin.id === 'bhandup'
        ? [start, { x: 270, y: 140 }, end]
        : [start, { x: 268, y: 202 }, { x: 270, y: 155 }, end];
    levels = origin.id === 'bhandup' ? ['moderate', 'clear'] : ['moderate', 'clear', 'clear'];
    trafficNote = `JVLR congested near junction; EEH northbound clear to Mulund (${etaMinutes ?? 14} min ETA).`;
  } else if (hospitalId === 'H3') {
    waypoints =
      origin.id === 'bhandup'
        ? [start, { x: 274, y: 114 }, { x: 284, y: 78 }, end]
        : [start, { x: 268, y: 202 }, { x: 274, y: 120 }, { x: 284, y: 78 }, end];
    levels =
      origin.id === 'bhandup'
        ? ['moderate', 'heavy', 'clear']
        : ['moderate', 'clear', 'heavy', 'clear'];
    trafficNote = `Heavy congestion near Mulund Check Naka; EEH Thane approach clear (${etaMinutes ?? 18} min ETA).`;
  } else if (hospitalId === 'H4') {
    waypoints = [start, { x: 266, y: 202 }, { x: 256, y: 265 }, { x: 236, y: 334 }, end];
    levels = ['moderate', 'heavy', 'moderate', 'clear'];
    trafficNote = `Heavy load on EEH southbound near Vikhroli–Chembur; Sion exit moderate (${etaMinutes ?? 22} min ETA).`;
  } else if (hospitalId === 'H5') {
    waypoints = [start, { x: 266, y: 202 }, { x: 256, y: 265 }, { x: 222, y: 368 }, end];
    levels = ['moderate', 'heavy', 'moderate', 'clear'];
    trafficNote = `EEH southbound congested mid-corridor; Dadar–Parel link clear (${etaMinutes ?? 28} min ETA).`;
  } else if (hospitalId === 'H6') {
    waypoints = [start, { x: 168, y: 195 }, { x: 170, y: 275 }, { x: 168, y: 342 }, end];
    levels = ['heavy', 'heavy', 'moderate', 'clear'];
    trafficNote = `Congested on JVLR westbound & WEH; Bandra approach moderate (${etaMinutes ?? 26} min ETA).`;
  }

  const segments: RouteSegment[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    segments.push({
      d: `M ${waypoints[i].x},${waypoints[i].y} L ${waypoints[i + 1].x},${waypoints[i + 1].y}`,
      traffic: levels[i % levels.length],
    });
  }

  return {
    waypoints,
    fullPathD: buildPolylineD(waypoints),
    segments,
    trafficNote,
  };
}

export function formatRemainingEta(etaMinutes: number | null, progress: number): string {
  if (etaMinutes === null) return '--';
  if (progress >= 0.99) return 'Arrived';
  const totalSec = Math.max(0, Math.round(etaMinutes * 60 * (1 - progress)));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
