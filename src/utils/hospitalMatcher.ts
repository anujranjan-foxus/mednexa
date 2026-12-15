import type { BedField, BypassedHospital, Hospital } from '../types/triage.ts';

export interface HospitalMatchOptions {
  requiredBedField: BedField;
  needsCathLab?: boolean;
  needsNeuroIcu?: boolean;
}

export interface HospitalMatchOutput {
  assignedHospital: Hospital | null;
  bypassedHospitals: BypassedHospital[];
  bedLocked: boolean;
  bedNote: string;
}

export function matchCompatibleHospital(
  hospitals: Hospital[],
  options: HospitalMatchOptions
): HospitalMatchOutput {
  const { requiredBedField, needsCathLab = false, needsNeuroIcu = false } = options;
  const sorted = [...hospitals].sort((a, b) => a.ETA_From_Powai - b.ETA_From_Powai);

  const bypassedHospitals: BypassedHospital[] = [];
  let assignedHospital: Hospital | null = null;

  for (const h of sorted) {
    const reasons: string[] = [];
    if (h[requiredBedField] <= 0) {
      reasons.push(
        requiredBedField === 'ICU_Beds'
          ? '0 ICU Beds Available'
          : requiredBedField === 'Burn_Beds'
          ? '0 Burn Beds Available'
          : '0 General Beds Available'
      );
    }
    if (needsCathLab && !h.Has_Cath_Lab) {
      reasons.push('No 24x7 Cath Lab');
    }
    if (needsNeuroIcu && !h.Has_Neuro_ICU) {
      reasons.push('No Neuro ICU');
    }

    if (reasons.length === 0) {
      assignedHospital = { ...h };
      break;
    } else {
      bypassedHospitals.push({
        hospitalId: h.id,
        name: h.name,
        etaMins: h.ETA_From_Powai,
        reason: reasons.join(' • '),
      });
    }
  }

  const bedLabel =
    requiredBedField === 'ICU_Beds'
      ? 'ICU Bed'
      : requiredBedField === 'Burn_Beds'
      ? 'Burn Bed'
      : 'General Bed';

  return {
    assignedHospital,
    bypassedHospitals,
    bedLocked: assignedHospital !== null,
    bedNote: assignedHospital
      ? `1 ${bedLabel} allocated at ${assignedHospital.name}`
      : 'No compatible bed available across network — escalate to Command',
  };
}
