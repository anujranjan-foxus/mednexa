import type { BedField, BypassedHospital, Hospital, IncidentOriginSummary } from '../types/triage.ts';
import { computeEtaMapForOrigin, detectIncidentLocation } from './mumbaiDistance.ts';

export interface HospitalMatchOptions {
  requiredBedField: BedField;
  needsCathLab?: boolean;
  needsNeuroIcu?: boolean;
  transcript?: string;
  incidentAreaHint?: string;
}

export interface HospitalMatchOutput {
  assignedHospital: Hospital | null;
  bypassedHospitals: BypassedHospital[];
  bedLocked: boolean;
  bedNote: string;
  incidentOrigin: IncidentOriginSummary;
  assignedEtaMins: number | undefined;
  etaByHospitalId: Record<string, number>;
}

export function matchCompatibleHospital(
  hospitals: Hospital[],
  options: HospitalMatchOptions
): HospitalMatchOutput {
  const {
    requiredBedField,
    needsCathLab = false,
    needsNeuroIcu = false,
    transcript = '',
    incidentAreaHint,
  } = options;

  const origin = detectIncidentLocation(transcript, incidentAreaHint);
  const etaByHospitalId = computeEtaMapForOrigin(origin, hospitals);

  // Rank hospitals strictly from NEAREST to FARTHEST relative to the caller's actual incident location
  const sorted = [...hospitals].sort((a, b) => {
    const etaA = etaByHospitalId[a.id] ?? a.ETA_From_Powai;
    const etaB = etaByHospitalId[b.id] ?? b.ETA_From_Powai;
    return etaA - etaB;
  });

  const bypassedHospitals: BypassedHospital[] = [];
  let assignedHospital: Hospital | null = null;
  let assignedEtaMins: number | undefined;

  for (const h of sorted) {
    const dynamicEta = etaByHospitalId[h.id] ?? h.ETA_From_Powai;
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
      assignedEtaMins = dynamicEta;
      break;
    } else {
      bypassedHospitals.push({
        hospitalId: h.id,
        name: h.name,
        etaMins: dynamicEta,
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
      ? `1 ${bedLabel} allocated at ${assignedHospital.name} (${assignedEtaMins} min from ${origin.shortLabel})`
      : 'No compatible bed available across network — escalate to Command',
    incidentOrigin: {
      id: origin.id,
      label: origin.label,
      shortLabel: origin.shortLabel,
      x: origin.x,
      y: origin.y,
      labelOffset: origin.labelOffset,
    },
    assignedEtaMins,
    etaByHospitalId,
  };
}
