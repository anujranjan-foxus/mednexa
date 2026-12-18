import type { Hospital, IncidentOriginSummary } from '../types/triage.ts';

export interface MumbaiLocation extends IncidentOriginSummary {
  lat: number;
  lng: number;
  zone: 'east-suburbs' | 'central-powai' | 'thane' | 'west-suburbs' | 'central-city' | 'south-mumbai';
  keywords: RegExp;
}

export interface HospitalGeoCoord {
  id: string;
  lat: number;
  lng: number;
  zone: MumbaiLocation['zone'];
}

export const HOSPITAL_GEO_COORDS: Record<string, HospitalGeoCoord> = {
  H1: { id: 'H1', lat: 19.1205, lng: 72.9175, zone: 'central-powai' }, // Hiranandani Powai
  H2: { id: 'H2', lat: 19.1636, lng: 72.9422, zone: 'east-suburbs' },  // Fortis Mulund
  H3: { id: 'H3', lat: 19.2089, lng: 72.9636, zone: 'thane' },         // Jupiter Thane
  H4: { id: 'H4', lat: 19.0411, lng: 72.8602, zone: 'central-city' },  // Sion LTMGH
  H5: { id: 'H5', lat: 19.0028, lng: 72.8421, zone: 'south-mumbai' },  // KEM Parel
  H6: { id: 'H6', lat: 19.0510, lng: 72.8291, zone: 'west-suburbs' },  // Lilavati Bandra
};

export const MUMBAI_INCIDENT_LOCATIONS: MumbaiLocation[] = [
  {
    id: 'iit-gate',
    label: 'IIT Bombay Main Gate (Powai / JVLR)',
    shortLabel: 'IIT Gate',
    lat: 19.1296,
    lng: 72.9154,
    x: 224,
    y: 196,
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
    zone: 'central-powai',
    keywords: /\b(iit|iit bombay|main gate|powai lake)\b/i,
  },
  {
    id: 'powai',
    label: 'Powai (Hiranandani Gardens)',
    shortLabel: 'Powai',
    lat: 19.1197,
    lng: 72.9051,
    x: 220,
    y: 206,
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
    zone: 'central-powai',
    keywords: /\b(powai|hiranandani|chandivali|saki vihar)\b/i,
  },
  {
    id: 'bhandup',
    label: 'Bhandup (LBS Marg)',
    shortLabel: 'Bhandup',
    lat: 19.1462,
    lng: 72.9372,
    x: 258,
    y: 160,
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
    zone: 'east-suburbs',
    keywords: /\b(bhandup|nahur|lbs marg|lbs road)\b/i,
  },
  {
    id: 'mulund',
    label: 'Mulund (LBS / EEH)',
    shortLabel: 'Mulund',
    lat: 19.1726,
    lng: 72.9565,
    x: 272,
    y: 118,
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
    zone: 'east-suburbs',
    keywords: /\b(mulund|check naka)\b/i,
  },
  {
    id: 'thane',
    label: 'Thane West (Eastern Express Hwy)',
    shortLabel: 'Thane',
    lat: 19.2050,
    lng: 72.9680,
    x: 286,
    y: 62,
    labelOffset: { dx: -10, dy: 12, anchor: 'end' },
    zone: 'thane',
    keywords: /\b(thane|ghodbunder|viviana|majiwada)\b/i,
  },
  {
    id: 'kanjurmarg',
    label: 'Kanjurmarg / Vikhroli (EEH)',
    shortLabel: 'Kanjurmarg',
    lat: 19.1145,
    lng: 72.9324,
    x: 266,
    y: 236,
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
    zone: 'east-suburbs',
    keywords: /\b(kanjurmarg|vikhroli|godrej)\b/i,
  },
  {
    id: 'ghatkopar',
    label: 'Ghatkopar (LBS / Metro Corridor)',
    shortLabel: 'Ghatkopar',
    lat: 19.0860,
    lng: 72.9080,
    x: 252,
    y: 274,
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
    zone: 'east-suburbs',
    keywords: /\b(ghatkopar|vidyavihar)\b/i,
  },
  {
    id: 'chembur',
    label: 'Chembur / Trombay Link',
    shortLabel: 'Chembur',
    lat: 19.0522,
    lng: 72.8994,
    x: 248,
    y: 338,
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
    zone: 'central-city',
    keywords: /\b(chembur|trombay|govandi|mankhurd)\b/i,
  },
  {
    id: 'kurla',
    label: 'Kurla / BKC Connector',
    shortLabel: 'Kurla / BKC',
    lat: 19.0726,
    lng: 72.8794,
    x: 220,
    y: 322,
    labelOffset: { dx: -10, dy: -4, anchor: 'end' },
    zone: 'central-city',
    keywords: /\b(kurla|bkc|bandra kurla|kalina|santacruz)\b/i,
  },
  {
    id: 'sion',
    label: 'Sion / Matunga (EEH)',
    shortLabel: 'Sion',
    lat: 19.0430,
    lng: 72.8620,
    x: 214,
    y: 372,
    labelOffset: { dx: 10, dy: -6, anchor: 'start' },
    zone: 'central-city',
    keywords: /\b(sion|matunga|dharavi|chunabhatti|wadala)\b/i,
  },
  {
    id: 'bandra',
    label: 'Bandra West (Hill Rd / Reclamation)',
    shortLabel: 'Bandra',
    lat: 19.0544,
    lng: 72.8342,
    x: 162,
    y: 356,
    labelOffset: { dx: -10, dy: -6, anchor: 'end' },
    zone: 'west-suburbs',
    keywords: /\b(bandra|pali hill|carter road|khar|linking road|reclamation)\b/i,
  },
  {
    id: 'andheri',
    label: 'Andheri / Juhu (WEH)',
    shortLabel: 'Andheri',
    lat: 19.1136,
    lng: 72.8510,
    x: 168,
    y: 224,
    labelOffset: { dx: -10, dy: -4, anchor: 'end' },
    zone: 'west-suburbs',
    keywords: /\b(andheri|juhu|versova|lokhandwala|jogeshwari|marol|saki naka|airport)\b/i,
  },
  {
    id: 'goregaon',
    label: 'Goregaon / Malad (WEH)',
    shortLabel: 'Goregaon',
    lat: 19.1663,
    lng: 72.8526,
    x: 168,
    y: 148,
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
    zone: 'west-suburbs',
    keywords: /\b(goregaon|malad|aarey|film city)\b/i,
  },
  {
    id: 'borivali',
    label: 'Borivali / Kandivali (WEH)',
    shortLabel: 'Borivali',
    lat: 19.2288,
    lng: 72.8544,
    x: 174,
    y: 66,
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
    zone: 'west-suburbs',
    keywords: /\b(borivali|kandivali|dahisar|national park)\b/i,
  },
  {
    id: 'dadar',
    label: 'Dadar / Prabhadevi',
    shortLabel: 'Dadar',
    lat: 19.0178,
    lng: 72.8478,
    x: 184,
    y: 416,
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
    zone: 'south-mumbai',
    keywords: /\b(dadar|shivaji park|prabhadevi|mahim)\b/i,
  },
  {
    id: 'parel',
    label: 'Parel / Lower Parel / Worli',
    shortLabel: 'Parel',
    lat: 19.0020,
    lng: 72.8360,
    x: 184,
    y: 454,
    labelOffset: { dx: -10, dy: 4, anchor: 'end' },
    zone: 'south-mumbai',
    keywords: /\b(parel|lower parel|worli|sewri|lalbaug|byculla)\b/i,
  },
  {
    id: 'colaba',
    label: 'South Mumbai (Marine Drive / Colaba)',
    shortLabel: 'Colaba',
    lat: 18.9220,
    lng: 72.8300,
    x: 154,
    y: 626,
    labelOffset: { dx: 10, dy: 4, anchor: 'start' },
    zone: 'south-mumbai',
    keywords: /\b(colaba|marine drive|churchgate|fort|cst|csmt|nariman point|malabar hill|girgaon|grant road|tardeo)\b/i,
  },
];

const DEFAULT_ORIGIN = MUMBAI_INCIDENT_LOCATIONS[1]; // Powai

export function detectIncidentLocation(transcript: string, explicitAreaHint?: string): MumbaiLocation {
  const combined = `${explicitAreaHint ?? ''} ${transcript ?? ''}`.trim();
  for (const loc of MUMBAI_INCIDENT_LOCATIONS) {
    if (loc.keywords.test(combined)) {
      return loc;
    }
  }
  return DEFAULT_ORIGIN;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Calibrated Powai baseline keeps existing Powai network assumptions exact
const POWAI_BASELINE_ETAS: Record<string, number> = {
  H1: 6,
  H2: 14,
  H3: 18,
  H4: 22,
  H5: 28,
  H6: 26,
};

export function computeHospitalEtaMinutes(origin: MumbaiLocation, hospital: Hospital): number {
  if (origin.id === 'powai') {
    return POWAI_BASELINE_ETAS[hospital.id] ?? hospital.ETA_From_Powai;
  }

  const target = HOSPITAL_GEO_COORDS[hospital.id];
  if (!target) return hospital.ETA_From_Powai;

  const straightKm = haversineKm(origin.lat, origin.lng, target.lat, target.lng);
  // Road distance multiplier (~1.32x) & Mumbai EMS corridor average speed (~30-38 km/h depending on arterial corridor)
  const isFastExpressway =
    (origin.zone === 'east-suburbs' || origin.zone === 'thane') &&
    (target.zone === 'east-suburbs' || target.zone === 'thane');
  const isCrossTown =
    (origin.zone === 'west-suburbs' && (target.zone === 'east-suburbs' || target.zone === 'thane')) ||
    (target.zone === 'west-suburbs' && (origin.zone === 'east-suburbs' || origin.zone === 'thane'));

  const avgSpeedKmPerMin = isFastExpressway ? 0.62 : isCrossTown ? 0.42 : 0.50;
  const roadKm = straightKm * (isCrossTown ? 1.42 : 1.28);
  const estimated = Math.round(roadKm / avgSpeedKmPerMin) + 3; // +3 min urban signal/entry buffer

  return Math.max(4, Math.min(58, estimated));
}

export function computeEtaMapForOrigin(
  origin: MumbaiLocation,
  hospitals: Hospital[]
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const h of hospitals) {
    map[h.id] = computeHospitalEtaMinutes(origin, h);
  }
  return map;
}
