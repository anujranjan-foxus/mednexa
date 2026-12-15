import type { BedField, Hospital, TriageResult } from '../types/triage';

export const TRIAGE_WEBHOOK_URL = (import.meta.env.VITE_TRIAGE_WEBHOOK_URL ?? '').trim();
export const BED_UPDATE_WEBHOOK_URL = (import.meta.env.VITE_BED_UPDATE_WEBHOOK_URL ?? '').trim();

export function hasLiveTriageWebhook(): boolean {
  return TRIAGE_WEBHOOK_URL.length > 0;
}

export async function runWebhookTriage(
  transcript: string,
  hospitals: Hospital[]
): Promise<TriageResult | null> {
  const endpoint = TRIAGE_WEBHOOK_URL || '/api/triage';
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        transcript,
        hospitals,
        timestamp: new Date().toISOString(),
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<TriageResult>;
    if (!data || !data.severity || !data.patientSummary) return null;

    return {
      id: data.id || `triage-${Date.now()}`,
      severity: data.severity,
      ambulanceTier: data.ambulanceTier || 'ALS-ICU',
      ambulanceId: data.ambulanceId || 'MH-01-EM-1084',
      requiredUnit: data.requiredUnit || 'Emergency ICU',
      requiredBedField: data.requiredBedField || 'ICU_Beds',
      conditionCategory: data.conditionCategory,
      patientSummary: data.patientSummary,
      redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
      copilotQuestions: Array.isArray(data.copilotQuestions) ? data.copilotQuestions : [],
      requiredPrep: Array.isArray(data.requiredPrep) ? data.requiredPrep : [],
      assignedHospital: data.assignedHospital ?? null,
      bypassedHospitals: Array.isArray(data.bypassedHospitals) ? data.bypassedHospitals : [],
      bedLocked: Boolean(data.assignedHospital),
      bedNote: data.bedNote || 'Bed status synchronized',
      rawTranscript: transcript,
      timestamp:
        data.timestamp ||
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function postBedUpdateWebhook(
  hospital: Hospital,
  field: BedField,
  delta: number
): Promise<void> {
  if (!BED_UPDATE_WEBHOOK_URL) return;
  try {
    await fetch(BED_UPDATE_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        bedField: field,
        delta,
        updatedCounts: {
          ICU_Beds: hospital.ICU_Beds,
          Burn_Beds: hospital.Burn_Beds,
          General_Beds: hospital.General_Beds,
        },
        timestamp: new Date().toISOString(),
      }),
    });
  } catch {
    // non-blocking webhook sync
  }
}
