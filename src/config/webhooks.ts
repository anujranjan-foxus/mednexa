import type { BedField, Hospital, TriageResult } from '../types/triage';

export const TRIAGE_WEBHOOK_URL = (import.meta.env.VITE_TRIAGE_WEBHOOK_URL ?? '').trim();
export const BED_UPDATE_WEBHOOK_URL = (import.meta.env.VITE_BED_UPDATE_WEBHOOK_URL ?? '').trim();

export function hasLiveTriageWebhook(): boolean {
  return TRIAGE_WEBHOOK_URL.length > 0;
}

export interface StreamPartialPreview {
  severity?: string;
  conditionCategory?: string;
  incidentArea?: string;
  patientSummary?: string;
}

export interface LiveTriageStreamCallbacks {
  signal?: AbortSignal;
  onStage?: (step: number) => void;
  onPartial?: (preview: StreamPartialPreview) => void;
}

export type LiveTriageOutcome =
  | { status: 'ok'; result: TriageResult }
  | { status: 'unconfigured' }
  | { status: 'aborted' }
  | { status: 'error'; message: string };

function normalizeTriagePayload(
  data: Partial<TriageResult>,
  transcript: string,
  defaultSource: TriageResult['source']
): TriageResult | null {
  if (!data || !data.severity || !data.patientSummary) return null;

  return {
    id: data.id || `triage-${Date.now()}`,
    severity: data.severity,
    ambulanceTier: data.ambulanceTier || 'ALS-ICU',
    ambulanceId: data.ambulanceId || 'MH-01-EM-2084',
    requiredUnit: data.requiredUnit || 'Emergency ICU',
    requiredBedField: data.requiredBedField || 'ICU_Beds',
    conditionCategory: data.conditionCategory,
    patientSummary: data.patientSummary,
    redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
    copilotQuestions: Array.isArray(data.copilotQuestions) ? data.copilotQuestions.slice(0, 2) : [],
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
    incidentOrigin: data.incidentOrigin,
    assignedEtaMins: data.assignedEtaMins,
    etaByHospitalId: data.etaByHospitalId,
    source: data.source ?? defaultSource,
  };
}

export async function runLiveTriageStream(
  transcript: string,
  hospitals: Hospital[],
  callbacks?: LiveTriageStreamCallbacks
): Promise<LiveTriageOutcome> {
  if (TRIAGE_WEBHOOK_URL) {
    try {
      callbacks?.onStage?.(1);
      const response = await fetch(TRIAGE_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: callbacks?.signal,
        body: JSON.stringify({
          transcript,
          hospitals,
          timestamp: new Date().toISOString(),
        }),
      });
      if (response.ok) {
        callbacks?.onStage?.(4);
        const data = (await response.json()) as Partial<TriageResult>;
        const normalized = normalizeTriagePayload(data, transcript, 'webhook-live');
        if (normalized) {
          return { status: 'ok', result: normalized };
        }
      } else if (response.status !== 405 && response.status !== 503 && response.status !== 404) {
        return { status: 'error', message: `Webhook returned HTTP ${response.status}.` };
      }
      // If webhook returned 405, 503, or 404, fall through seamlessly to try server /api/triage/stream
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'aborted' };
      }
      // network/fetch error on external webhook falls through to server stream
    }
  }

  try {
    const response = await fetch('/api/triage/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      cache: 'no-store',
      signal: callbacks?.signal,
      body: JSON.stringify({
        transcript,
        hospitals,
        timestamp: new Date().toISOString(),
        requestNonce: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      }),
    });

    // If streaming SSE endpoint returns 405 Method Not Allowed, attempt non-streaming POST /api/triage
    if (response.status === 405) {
      try {
        const fallbackRes = await fetch('/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          signal: callbacks?.signal,
          body: JSON.stringify({
            transcript,
            hospitals,
            timestamp: new Date().toISOString(),
            requestNonce: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          }),
        });
        if (fallbackRes.ok) {
          const fallbackData = (await fallbackRes.json()) as Partial<TriageResult>;
          const normalized = normalizeTriagePayload(fallbackData, transcript, 'gemini-live');
          if (normalized) {
            callbacks?.onStage?.(4);
            return { status: 'ok', result: normalized };
          }
        }
      } catch {
        // proceed to unconfigured fallback
      }
      return { status: 'unconfigured' };
    }

    if (response.status === 503 || response.status === 404) {
      return { status: 'unconfigured' };
    }

    if (!response.ok) {
      let msg = `Live triage request failed (HTTP ${response.status}).`;
      try {
        const errBody = (await response.json()) as { error?: string };
        if (errBody?.error) msg = errBody.error;
      } catch {
        // ignore JSON parse failure
      }
      return { status: 'error', message: msg };
    }

    if (!response.body) {
      return { status: 'error', message: 'Streaming response body unavailable.' };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: TriageResult | null = null;
    let streamError: string | null = null;

    const processEventBlock = (block: string) => {
      const lines = block.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      const rawData = dataLines.join('\n');
      try {
        const parsed = JSON.parse(rawData) as Record<string, unknown>;
        if (eventName === 'stage' && typeof parsed.step === 'number') {
          callbacks?.onStage?.(parsed.step);
        } else if (eventName === 'partial') {
          callbacks?.onPartial?.(parsed as StreamPartialPreview);
        } else if (eventName === 'result') {
          finalResult = normalizeTriagePayload(parsed as Partial<TriageResult>, transcript, 'gemini-live');
        } else if (eventName === 'error') {
          streamError =
            typeof parsed.error === 'string' ? parsed.error : 'Live clinical triage stream failed.';
        }
      } catch {
        // ignore malformed chunk
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let separatorIdx = buffer.indexOf('\n\n');
      while (separatorIdx !== -1) {
        const block = buffer.slice(0, separatorIdx).trim();
        buffer = buffer.slice(separatorIdx + 2);
        if (block) processEventBlock(block);
        separatorIdx = buffer.indexOf('\n\n');
      }
    }

    if (buffer.trim()) {
      processEventBlock(buffer.trim());
    }

    if (streamError) {
      return { status: 'error', message: streamError };
    }
    if (!finalResult) {
      // Retry clean non-streaming endpoint before reporting failure
      try {
        const retryRes = await fetch('/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          signal: callbacks?.signal,
          body: JSON.stringify({
            transcript,
            hospitals,
            timestamp: new Date().toISOString(),
            requestNonce: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          }),
        });
        if (retryRes.status === 503 || retryRes.status === 404) {
          return { status: 'unconfigured' };
        }
        if (retryRes.ok) {
          const retryData = (await retryRes.json()) as Partial<TriageResult>;
          const normalized = normalizeTriagePayload(retryData, transcript, 'gemini-live');
          if (normalized) {
            callbacks?.onStage?.(4);
            return { status: 'ok', result: normalized };
          }
        }
      } catch {
        // fall through to stream-closed error
      }
      return { status: 'error', message: 'Live triage stream closed without a final result.' };
    }
    return { status: 'ok', result: finalResult };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'aborted' };
    }
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Network error during live AI triage.',
    };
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

export type LiveAdvisoryOutcome =
  | { status: 'ok'; suggestions: string[]; updatedAt: string; source: 'gemini-live' }
  | { status: 'unconfigured' }
  | { status: 'aborted' }
  | { status: 'error'; message: string };

export async function fetchLiveAdvisory(
  transcript: string,
  signal?: AbortSignal
): Promise<LiveAdvisoryOutcome> {
  try {
    const res = await fetch('/api/advisory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal,
      body: JSON.stringify({
        transcript,
        timestamp: new Date().toISOString(),
        requestNonce: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      }),
    });

    if (res.status === 404 || res.status === 405 || res.status === 503) {
      return { status: 'unconfigured' };
    }

    if (!res.ok) {
      let msg = `Advisory request failed (HTTP ${res.status}).`;
      try {
        const errBody = (await res.json()) as { error?: string };
        if (errBody?.error) msg = errBody.error;
      } catch {
        // ignore JSON parse failure
      }
      return { status: 'error', message: msg };
    }

    const data = (await res.json()) as {
      suggestions?: unknown;
      updatedAt?: string;
    };

    const suggestions = Array.isArray(data.suggestions)
      ? data.suggestions
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .slice(0, 2)
      : [];

    if (suggestions.length === 0) {
      return { status: 'unconfigured' };
    }

    return {
      status: 'ok',
      suggestions,
      updatedAt:
        data.updatedAt ||
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      source: 'gemini-live',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'aborted' };
    }
    return { status: 'unconfigured' };
  }
}

export interface SharedSystemPayload {
  version: number;
  hospitals: Hospital[] | null;
  briefs: TriageResult[];
  activeTriage: TriageResult | null;
  updatedAt: number;
}

export async function fetchSharedState(): Promise<SharedSystemPayload | null> {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as SharedSystemPayload;
  } catch {
    return null;
  }
}

export async function pushSharedState(payload: {
  hospitals?: Hospital[];
  briefs?: TriageResult[];
  activeTriage?: TriageResult | null;
}): Promise<void> {
  try {
    await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
  } catch {
    // ignore transient sync failure
  }
}

