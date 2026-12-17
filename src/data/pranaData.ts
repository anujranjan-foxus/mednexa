import type { DemoPreset, Hospital } from '../types/triage';
import { getDefaultTreatmentsForHospital } from './treatmentPresets';
export const STORAGE_KEYS = {
  hospitals: 'mednexa_hospitals_v1',
  briefs: 'mednexa_briefs_v1',
  activeTriage: 'mednexa_active_dispatch_v1',
} as const;

export const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: 'H1',
    name: 'Hiranandani Hospital',
    area: 'Powai',
    ETA_From_Powai: 6,
    ICU_Beds: 0,
    Burn_Beds: 0,
    General_Beds: 4,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: false,
  },
  {
    id: 'H2',
    name: 'Fortis Hospital',
    area: 'Mulund',
    ETA_From_Powai: 14,
    ICU_Beds: 3,
    Burn_Beds: 0,
    General_Beds: 6,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: true,
  },
  {
    id: 'H3',
    name: 'Jupiter Hospital',
    area: 'Thane',
    ETA_From_Powai: 18,
    ICU_Beds: 4,
    Burn_Beds: 2,
    General_Beds: 8,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: true,
  },
  {
    id: 'H4',
    name: 'Sion Hospital (LTMGH)',
    area: 'Sion',
    ETA_From_Powai: 22,
    ICU_Beds: 2,
    Burn_Beds: 3,
    General_Beds: 12,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: true,
  },
  {
    id: 'H5',
    name: 'KEM Hospital',
    area: 'Parel',
    ETA_From_Powai: 28,
    ICU_Beds: 5,
    Burn_Beds: 4,
    General_Beds: 15,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: true,
  },
  {
    id: 'H6',
    name: 'Lilavati Hospital',
    area: 'Bandra',
    ETA_From_Powai: 26,
    ICU_Beds: 3,
    Burn_Beds: 0,
    General_Beds: 5,
    Has_Cath_Lab: true,
    Has_Neuro_ICU: true,
  },
];

export const DEMO_PRESETS: DemoPreset[] = [
  {
    key: 'cardiac',
    label: '1. Cardiac Arrest (Powai - Hinglish)',
    tag: 'STEMI',
    severity: 'CRITICAL',
    transcript:
      'Hello emergency! Powai Hiranandani gardens ke paas mere papa ko achanak chest mein bahut tez dard ho raha hai, left arm mein pain ja raha hai aur unhe paseena aa raha hai. He is 58 and diabetic. Please jaldi ambulance bhejo!',
  },
  {
    key: 'burn',
    label: '2. Cylinder Burn Injury (Bhandup)',
    tag: '40% BURN',
    severity: 'CRITICAL',
    transcript:
      'Sir Bhandup LBS road pe ek small workshop mein cylinder blast hua hai. Ek worker ke chest aur haath par 40% deep burns hain, woh conscious hai par shock mein hai. Burn ward wali ambulance chahiye!',
  },
  {
    key: 'fracture',
    label: '3. Cyclist Fracture (IIT Gate)',
    tag: 'TRAUMA',
    severity: 'STABLE',
    transcript:
      'Hi, a cyclist slipped near IIT Bombay main gate. He has a suspected wrist fracture and minor scrapes on his knee. No head injury, completely conscious and talking normally.',
  },
  {
    key: 'stroke',
    label: '4. Acute Stroke / Face Droop (Mulund)',
    tag: 'STROKE',
    severity: 'CRITICAL',
    transcript:
      'Emergency please! Near Mulund station, a 66-year-old patient suddenly cannot lift his right arm, one side of his face is drooping, and his speech became completely slurred 15 minutes ago!',
  },
];

export function cloneHospitals(list: Hospital[]): Hospital[] {
  return list.map((h) => ({
    ...h,
    treatments: h.treatments
      ? h.treatments.map((t) => ({ ...t }))
      : getDefaultTreatmentsForHospital(h),
  }));
}
