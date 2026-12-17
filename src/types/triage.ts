export type BedField = 'ICU_Beds' | 'Burn_Beds' | 'General_Beds';

export type Severity = 'CRITICAL' | 'URGENT' | 'STABLE' | 'INVALID';

export type ConsoleTab = 'dispatch' | 'corridor' | 'er-portal';

export interface HospitalTreatment {
  id: string;
  name: string;
  category: string;
  isProvided: boolean;
  isCustom?: boolean;
}

export interface Hospital {
  id: string;
  name: string;
  area: string;
  ETA_From_Powai: number;
  ICU_Beds: number;
  Burn_Beds: number;
  General_Beds: number;
  Has_Cath_Lab: boolean;
  Has_Neuro_ICU: boolean;
  treatments?: HospitalTreatment[];
}

export interface BypassedHospital {
  hospitalId: string;
  name: string;
  etaMins: number;
  reason: string;
}

export interface IncidentOriginSummary {
  id: string;
  label: string;
  shortLabel: string;
  x: number;
  y: number;
  labelOffset: { dx: number; dy: number; anchor: 'start' | 'end' };
}

export interface TriageResult {
  id: string;
  severity: Severity;
  ambulanceTier: 'ALS-ICU' | 'BLS' | 'NONE';
  ambulanceId: string;
  requiredUnit: string;
  requiredBedField: BedField;
  conditionCategory?: string;
  patientSummary: string;
  redFlags: string[];
  copilotQuestions: string[];
  requiredPrep: string[];
  assignedHospital: Hospital | null;
  bypassedHospitals: BypassedHospital[];
  bedLocked: boolean;
  bedNote: string;
  rawTranscript: string;
  timestamp: string;
  erPrepSentAt?: string;
  incidentOrigin?: IncidentOriginSummary;
  assignedEtaMins?: number;
  etaByHospitalId?: Record<string, number>;
  source?: 'gemini-live' | 'webhook-live' | 'local-fallback';
}

export interface DemoPreset {
  key: 'cardiac' | 'burn' | 'fracture' | 'stroke';
  label: string;
  tag: string;
  severity: Severity;
  transcript: string;
}

export interface AdvisoryResult {
  suggestions: string[];
  updatedAt: string;
  source: 'gemini-live' | 'local-fallback';
}

