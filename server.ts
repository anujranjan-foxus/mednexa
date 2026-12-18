import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { BedField, Hospital, Severity, TriageResult } from './src/types/triage.ts';
import {
  classifyNonThreateningCautionCase,
  enforceNonCriticalTraumaPolicy,
} from './src/utils/cautionPolicy.ts';
import { matchCompatibleHospital } from './src/utils/hospitalMatcher.ts';
import { stripHumanNamesFromTranscript } from './src/utils/privacySanitizer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getConfiguredGeminiApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'MY_GEMINI_API_KEY') continue;
    return trimmed;
  }
  return null;
}

function getTextAi(): GoogleGenAI | null {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAudioAi(): GoogleGenAI | null {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseJsonObjectFromModel<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch?.[1]?.trim() || trimmed;
  const objMatch = candidate.match(/(\{[\s\S]*\})/);
  const jsonSlice = objMatch?.[1] || candidate;
  return JSON.parse(jsonSlice) as T;
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const record = interaction as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  if (typeof record.output_text === 'string' && record.output_text.trim()) {
    return record.output_text.trim();
  }

  if (Array.isArray(record.outputs)) {
    const outText = record.outputs
      .filter((o) => o && o.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text as string)
      .join('');
    if (outText.trim()) return outText.trim();
  }

  if (Array.isArray(record.steps)) {
    const stepText = record.steps
      .filter((s) => s && s.type === 'model_output' && Array.isArray(s.content))
      .flatMap((s) => s.content ?? [])
      .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string)
      .join('');
    if (stepText.trim()) return stepText.trim();
  }

  return '';
}

function formatGeminiApiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(raw)) {
    return 'Gemini API key is invalid or rejected. Update GEMINI_API_KEY in Settings > Secrets.';
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return 'Gemini API permission denied (HTTP 403). Verify GEMINI_API_KEY access in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|429|quota|rate limit/i.test(raw)) {
    return 'Gemini API quota or rate limit exceeded (HTTP 429). Retry shortly or check billing/quota.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed/i.test(raw)) {
    return 'Unable to reach Gemini API from server (network error).';
  }
  return raw || fallback;
}

const TRIAGE_SYSTEM_INSTRUCTION = `You are an expert Pre-Hospital Emergency Medical Dispatcher & Clinical Assessment Physician AI for Mumbai Emergency Services (NHM Protocol).
Analyze the caller transcript (English, Hindi, Hinglish, or Marathi-accented phrasing) and output precise structured clinical assessment JSON.

SCOPE & CLINICAL BREADTH:
- Extract "incidentArea": the exact Mumbai neighborhood/landmark mentioned (e.g., Powai, IIT Gate, Bhandup, Mulund, Thane, Bandra, Sion, Parel, Dadar, Andheri, Goregaon, Borivali, Ghatkopar, Vikhroli, Kurla, Chembur, Colaba) so the nearest compatible hospital can be routed accurately. Use "Powai" only if no location is mentioned.
- Handle ANY medical, surgical, toxicological, environmental, pediatric, obstetric, psychiatric, or trauma emergency, including:
  * Animal / Dog / Stray Canine / Monkey / Cat Bites: classify WHO Category I/II/III exposure, vascular/hemorrhage risk, anatomical rabies transit risk (face/neck/hands vs extremities), 15-min soap-and-running-water irrigation, ERIG/HRIG + ARV + TT prophylaxis, and contraindication against tight primary wound suturing or herbal pastes.
  * Snakebites / Ophidism: distinguish neurotoxic (ptosis, diplopia, dysphagia, bulbar/respiratory paralysis) vs hemotoxic/VICC (oozing, hematuria, ecchymosis, 20WBCT coagulopathy), strict limb immobilization at/below heart level, and strict prohibition on tourniquets, incisions, or venom suction.
  * Cardiac / ACS / STEMI / Arrhythmias / Hypertensive Emergency, Acute CVA / Code Stroke (BE-FAST: facial droop, arm drift/weakness, slurred speech/aphasia, sudden confusion/ataxia/vision loss, Last Known Well — classify as CRITICAL, ALS-ICU, needsNeuroIcu=true, ICU_Beds) / Status Epilepticus / TBI, Thermal/Electrical/Chemical Burns (%TBSA, Parkland, inhalation injury), Scorpion Sting, Submersion/Near-Drowning, Heatstroke, Organophosphate/Poisoning/Overdose, Anaphylaxis/Status Asthmaticus/COPD, Obstetric/Eclampsia/PPH, GI Hemorrhage/DKA/Hypoglycemia, Polytrauma/ATLS Hemorrhage, and Localized Musculoskeletal Trauma.
- Normal Injuries & Non-Threatening / Low-Acuity Calls — STRICTLY NON-CRITICAL (SHOW "TRAUMA" + SEND "BLS" AMBULANCE + SCREEN OVER PHONE):
  * Normal or superficial injuries (e.g., minor scratches, scrapes, bruises, paper cuts, small/superficial cuts, abrasions, blisters, splinters, stubbed toes, mild sunburns, bug bites without dyspnea/anaphylaxis, mild sprains) MUST ALWAYS be marked severity = "STABLE" and NEVER CRITICAL or ALS-ICU.
  * NEVER reject minor, logistical, caregiver, or anxiety calls as INVALID. These include:
    1. Minor ailments: common cold, sore throat, body aches, mild/low-grade fever (without OTC meds), minor scratches/scrapes/bruises, stubbed toe, paper cut, superficial bleeding needing an adhesive bandage, hangover wanting IV fluids, mild sunburn, simple bug bite without allergic reaction or trouble breathing.
    2. Logistical/financial workarounds: "free taxi" / routine clinic appointment / visiting someone, attempting to skip waiting room, weekend BP/pain medication refills.
    3. Chronic neglect & caregiver burnout: clogged urinary catheter, dislodged feeding tube (uncomfortable, not life-threatening), lifting assistance (uninjured elderly relative slid off couch), dementia/chronic illness caregiver exhaustion.
    4. Anxiety & misunderstood bodily sensations: panic attacks mimicking heart attack, dark urine (dehydration), mild acid reflux / mild indigestion after spicy food, leg/limb fell asleep, general weakness.
  * Because a dispatcher cannot see the patient over the phone—and "mild indigestion" or "general weakness" or a "panic attack" can mask a silent heart attack or acute stroke (1-in-1000 masked catastrophe risk)—ALWAYS err on the side of caution:
    - NEVER use severity = "CRITICAL". Mark minor scratches, scrapes, bruises, small cuts, colds, hangovers, sunburns, bug bites, refills, routine device/catheter calls, caregiver exhaustion, dark urine, or ANY slightest medical symptom strictly as severity = "STABLE". Use severity = "URGENT" only when indigestion/reflux, panic attack, general weakness, dizziness, or limb numbness/asleep could mask silent ACS or stroke.
    - ALWAYS set ambulanceTier = "BLS" (never ALS-ICU, never NONE), requiredBedField = "General_Beds", needsCathLab = false, needsNeuroIcu = false.
    - DISPATCH REGARDLESS OF PHRASING: Dispatch the appropriate ambulance (BLS for slight/minor issues, ALS-ICU for critical emergencies) REGARDLESS of whether the caller says "send ambulance", "send rescue", "don't send ambulance", or anything else — base dispatch strictly on whether ANY medical issue is present.
    - Explicitly include the word "Trauma" in both conditionCategory and requiredUnit (e.g., "Minor Trauma & Non-Threatening Presentation — BLS Caution Dispatch" and "Trauma & Acute General ER (BLS Evaluation)").
    - In copilotQuestions, ask targeted phone screening questions to rule out silent myocardial infarction (chest pressure, jaw/arm radiation, sweating, dyspnea) and acute stroke (facial droop, arm weakness, slurred speech) while advising calm rest until BLS arrival.
- Non-Important / Prank / Speaking Something Else (e.g., prank calls, jokes, weather, pizza orders, random chat/gibberish, profanity or unrelated chatter with ZERO medical issue/symptom):
  * Classify strictly as severity = "INVALID", ambulanceTier = "NONE", requiredUnit = "No Action Taken", conditionCategory = "No Action Taken — Non-Important / Unrelated Call", patientSummary starting with "No action taken.", requiredBedField = "General_Beds", needsCathLab = false, needsNeuroIcu = false.
  * IMPORTANT: If there is even the slightest medical issue (even a very minor scratch, tiny cut, mild headache, slight cough), do NOT return INVALID — always send a BLS ambulance instead!

STYLE & TECHNICAL RIGOR:
- Use precise clinical and emergency-medicine terminology (e.g., hemodynamic instability, diaphoresis, neurovascular intactness, 20WBCT coagulopathy, WHO Category III rabies prophylaxis, RIG infiltration, bulbar palsy, Parkland crystalloid resuscitation, C-spine immobilization, SpO2 hypoxemia, ATLS hemostasis, semi-Fowler positioning).
- Do NOT act like a conversational assistant. Output only crisp clinical data and concise bullet items.
- PRIVACY: Intentionally ignore any human personal names in caller input (e.g., Rajesh, Mahesh, Riya, Eric, John); never include or repeat any human names in patientSummary or other fields.
- "copilotQuestions" MUST contain strictly 2 concise, high-impact bulleted items (never more than 2):
  (1) one targeted clinical follow-up question for verification (specifically screening unseen callers for silent heart attack / stroke when complaints sound mild), AND
  (2) one immediate "ADVISORY:" or "CONTRAINDICATION ADVISORY:" action for the caller.
- Never invent hospital names or bed numbers; bed selection is performed separately from your clinical requirements.`;

const ADVISORY_SYSTEM_INSTRUCTION = `You are a silent non-conversational Emergency Call Clinical Advisory engine.
Do NOT act like a conversational assistant. Never output greetings, chat replies, or prose paragraphs.
PRIVACY: Intentionally ignore any human personal names in the transcript (e.g., Rajesh, Mahesh, Riya, Eric, John); never output personal names.
Remember: over the phone, the dispatcher cannot see the patient. Even minor complaints ("mild indigestion", "general weakness", "panic attack", "reflux", "leg fell asleep", "colds", "lifting help") could mask a silent heart attack or stroke.
Analyze the entire caller transcript so far and return JSON containing strictly 2 concise bulleted suggestions for the dispatcher:
1. One targeted clinical follow-up screening question (e.g., BE-FAST stroke checks or silent ACS checks: sweating, jaw/arm pain, shortness of breath).
2. One immediate pre-hospital "ADVISORY:" or "CONTRAINDICATION ADVISORY:" instruction based on symptoms.
Keep each suggestion under 24 words. Always return strictly 2 items in "suggestions".`;

const ADVISORY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Strictly 2 concise bulleted dispatcher follow-up / clinical advisory items.',
    },
  },
  required: ['suggestions'],
};

const TRIAGE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    incidentArea: {
      type: 'string',
      description: 'Mumbai neighborhood or landmark from caller transcript (e.g., Powai, Bhandup, Bandra, Sion, Parel, Dadar, Thane, Mulund, Andheri, Colaba, IIT Gate).',
    },
    severity: {
      type: 'string',
      enum: ['CRITICAL', 'URGENT', 'STABLE', 'INVALID'],
      description: 'Clinical acuity or INVALID for non-emergency/prank inputs.',
    },
    ambulanceTier: {
      type: 'string',
      enum: ['ALS-ICU', 'BLS', 'NONE'],
      description: 'Required EMS transport tier (NONE when INVALID).',
    },
    conditionCategory: {
      type: 'string',
      description: 'Specific clinical syndrome classification using medical terminology.',
    },
    requiredUnit: {
      type: 'string',
      description: 'Target specialized receiving unit (e.g., Medical ICU + Toxicology & ASV Protocol).',
    },
    requiredBedField: {
      type: 'string',
      enum: ['ICU_Beds', 'Burn_Beds', 'General_Beds'],
      description: 'Hospital bed category required.',
    },
    needsCathLab: {
      type: 'boolean',
      description: 'True only when acute coronary syndrome / primary PCI cath lab is required.',
    },
    needsNeuroIcu: {
      type: 'boolean',
      description: 'True when acute stroke, status epilepticus, or severe TBI requires Neuro ICU.',
    },
    patientSummary: {
      type: 'string',
      description: 'Concise 1-2 sentence clinical synthesis using accurate medical terminology.',
    },
    redFlags: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 concise clinical red flags or risk stratifiers.',
    },
    copilotQuestions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Strictly 2 concise bulleted items: 1 follow-up verification question and 1 pre-hospital ADVISORY / CONTRAINDICATION ADVISORY.',
    },
    requiredPrep: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 hospital ER preparation items (antidotes, imaging, airway/resuscitation, RIG/ASV, etc.).',
    },
  },
  required: [
    'incidentArea',
    'severity',
    'ambulanceTier',
    'conditionCategory',
    'requiredUnit',
    'requiredBedField',
    'needsCathLab',
    'needsNeuroIcu',
    'patientSummary',
    'redFlags',
    'copilotQuestions',
    'requiredPrep',
  ],
};

interface ParsedLlmTriage {
  incidentArea?: string;
  severity?: Severity;
  ambulanceTier?: 'ALS-ICU' | 'BLS' | 'NONE';
  conditionCategory?: string;
  requiredUnit?: string;
  requiredBedField?: BedField;
  needsCathLab?: boolean;
  needsNeuroIcu?: boolean;
  patientSummary?: string;
  redFlags?: string[];
  copilotQuestions?: string[];
  requiredPrep?: string[];
}

function normalizeAudioMimeType(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/mp3' ||
    base === 'audio/mpeg'
  ) {
    return base === 'audio/mpeg' ? 'audio/mp3' : base;
  }
  return 'audio/webm';
}

function selectAmbulanceUnitId(severity: Severity, tier: 'ALS-ICU' | 'BLS' | 'NONE', category: string): string {
  if (severity === 'INVALID' || tier === 'NONE') return 'NO-DISPATCH';
  if (tier === 'BLS') return 'MH-01-BL-2044';
  const lower = category.toLowerCase();
  if (/burn|electric|chemical/.test(lower)) return 'MH-01-EM-1092';
  if (/snake|ophid|poison|toxic/.test(lower)) return 'MH-01-EM-1096';
  if (/dog|canine|rabies|animal/.test(lower)) return 'MH-01-EM-1091';
  if (/stroke|neuro|seizure|tbi/.test(lower)) return 'MH-01-EM-2087';
  if (/obstetric|maternal|eclampsia/.test(lower)) return 'MH-01-EM-1098';
  if (/cardiac|coronary|stemi|acs/.test(lower)) return 'MH-01-EM-2084';
  return 'MH-01-EM-1095';
}

function extractPartialJsonPreview(buffer: string): {
  severity?: string;
  conditionCategory?: string;
  incidentArea?: string;
  patientSummary?: string;
} {
  const pickField = (field: string): string | undefined => {
    const match = buffer.match(new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`));
    if (!match) return undefined;
    return match[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim();
  };
  return {
    severity: pickField('severity'),
    conditionCategory: pickField('conditionCategory'),
    incidentArea: pickField('incidentArea'),
    patientSummary: pickField('patientSummary'),
  };
}

function buildTriageResultFromParsed(
  parsed: ParsedLlmTriage,
  transcript: string,
  hospitalList: Hospital[]
): TriageResult {
  const cautionOverride = classifyNonThreateningCautionCase(transcript);
  const validSeverities: Severity[] = ['CRITICAL', 'URGENT', 'STABLE', 'INVALID'];
  const parsedSeverity: Severity = validSeverities.includes(parsed.severity as Severity)
    ? (parsed.severity as Severity)
    : 'URGENT';

  const severity: Severity = cautionOverride ? cautionOverride.severity : parsedSeverity;

  const ambulanceTier: 'ALS-ICU' | 'BLS' | 'NONE' = cautionOverride
    ? 'BLS'
    : severity === 'INVALID'
    ? 'NONE'
    : severity === 'CRITICAL'
    ? parsed.ambulanceTier === 'BLS'
      ? 'BLS'
      : 'ALS-ICU'
    : parsed.ambulanceTier === 'ALS-ICU'
    ? 'ALS-ICU'
    : 'BLS';

  const validBedFields: BedField[] = ['ICU_Beds', 'Burn_Beds', 'General_Beds'];
  const requiredBedField: BedField = cautionOverride
    ? 'General_Beds'
    : validBedFields.includes(parsed.requiredBedField as BedField)
    ? (parsed.requiredBedField as BedField)
    : 'General_Beds';

  const conditionCategory =
    cautionOverride && !/trauma/i.test(parsed.conditionCategory ?? '')
      ? cautionOverride.conditionCategory
      : parsed.conditionCategory?.trim() ||
        cautionOverride?.conditionCategory ||
        'Acute Pre-Hospital Clinical Presentation';

  const nowStr = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (severity === 'INVALID') {
    const rawSummary =
      parsed.patientSummary?.trim() ||
      'Call does not describe a medical issue or emergency — no ambulance dispatched.';
    const noActionSummary = /^no action taken/i.test(rawSummary)
      ? rawSummary
      : `No action taken. ${rawSummary}`;
    return {
      id: `triage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      severity: 'INVALID',
      ambulanceTier: 'NONE',
      ambulanceId: 'NO-DISPATCH',
      requiredUnit: 'No Action Taken',
      requiredBedField: 'General_Beds',
      conditionCategory: 'No Action Taken — Non-Important / Unrelated Call',
      patientSummary: noActionSummary,
      redFlags:
        Array.isArray(parsed.redFlags) && parsed.redFlags.length > 0
          ? parsed.redFlags.slice(0, 4)
          : ['No medical issue detected', 'No action taken'],
      copilotQuestions:
        Array.isArray(parsed.copilotQuestions) && parsed.copilotQuestions.length > 0
          ? parsed.copilotQuestions.slice(0, 2)
          : [
              'Verify emergency intent directly: "Is a patient experiencing any medical issue, injury, pain, or symptom?"',
              'ADVISORY: No action taken for prank or unrelated calls; keep channel clear.',
            ],
      requiredPrep: ['No Action Taken', 'No ER Bed Allocated'],
      assignedHospital: null,
      bypassedHospitals: [],
      bedLocked: false,
      bedNote: 'No action taken — no ambulance dispatched or hospital bed allocated',
      rawTranscript: stripHumanNamesFromTranscript(transcript),
      timestamp: nowStr,
      source: 'gemini-live',
    };
  }

  const match = matchCompatibleHospital(hospitalList, {
    requiredBedField,
    needsCathLab: cautionOverride ? false : Boolean(parsed.needsCathLab),
    needsNeuroIcu: cautionOverride ? false : Boolean(parsed.needsNeuroIcu),
    transcript,
    incidentAreaHint: parsed.incidentArea,
  });

  const baseResult: TriageResult = {
    id: `triage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    severity,
    ambulanceTier,
    ambulanceId: cautionOverride
      ? cautionOverride.ambulanceId
      : selectAmbulanceUnitId(severity, ambulanceTier, conditionCategory),
    requiredUnit:
      cautionOverride && !/trauma/i.test(parsed.requiredUnit ?? '')
        ? cautionOverride.requiredUnit
        : parsed.requiredUnit?.trim() ||
          cautionOverride?.requiredUnit ||
          'Emergency Resuscitation & Acute Care',
    requiredBedField,
    conditionCategory,
    patientSummary:
      parsed.patientSummary?.trim() ||
      cautionOverride?.patientSummaryNote ||
      'Acute clinical presentation requiring physician assessment.',
    redFlags:
      Array.isArray(parsed.redFlags) && parsed.redFlags.length > 0
        ? parsed.redFlags.slice(0, 5)
        : cautionOverride?.redFlags ?? ['Clinical assessment indicated'],
    copilotQuestions:
      Array.isArray(parsed.copilotQuestions) && parsed.copilotQuestions.length > 0
        ? parsed.copilotQuestions.slice(0, 2)
        : cautionOverride?.copilotQuestions ?? [
            'Assess AVPU responsiveness, respiratory effort, and active bleeding.',
            'ADVISORY: Keep patient comfortable and airway clear until ambulance arrival.',
          ],
    requiredPrep:
      Array.isArray(parsed.requiredPrep) && parsed.requiredPrep.length > 0
        ? parsed.requiredPrep.slice(0, 5)
        : cautionOverride?.requiredPrep ?? ['Triage Resuscitation Bay & Multiparameter Monitor'],
    assignedHospital: match.assignedHospital,
    bypassedHospitals: match.bypassedHospitals,
    bedLocked: match.bedLocked,
    bedNote: match.bedNote,
    rawTranscript: stripHumanNamesFromTranscript(transcript),
    timestamp: nowStr,
    incidentOrigin: match.incidentOrigin,
    assignedEtaMins: match.assignedEtaMins,
    etaByHospitalId: match.etaByHospitalId,
    source: 'gemini-live',
  };

  return enforceNonCriticalTraumaPolicy(baseResult, transcript);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Global CORS and preflight handling for all /api endpoints to prevent HTTP 405 Method Not Allowed
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const textClient = getTextAi();
    const audioClient = getAudioAi();
    res.json({
      ok: true,
      transcribeConfigured: Boolean(audioClient),
      triageConfigured: Boolean(textClient),
    });
  });

  app.post('/api/triage/stream', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const textClient = getTextAi();
    if (!textClient) {
      return res.status(503).json({
        error: 'Clinical LLM triage service is not configured on the server.',
      });
    }

    const { transcript, hospitals } = (req.body ?? {}) as {
      transcript?: unknown;
      hospitals?: Hospital[];
    };

    if (typeof transcript !== 'string' || transcript.trim().length === 0) {
      return res.status(400).json({ error: 'Non-empty caller transcript is required.' });
    }

    const sanitizedTranscript = stripHumanNamesFromTranscript(transcript) || transcript.trim();
    const hospitalList = Array.isArray(hospitals) ? hospitals : [];
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, payload: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      sendEvent('stage', { step: 1 });

      const stream = await textClient.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: TRIAGE_SYSTEM_INSTRUCTION,
        input: `Caller transcript:\n"""\n${sanitizedTranscript}\n"""\n\nReturn the structured clinical triage JSON.`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRIAGE_RESPONSE_SCHEMA,
        },
        stream: true,
        store: false,
      });

      let rawJson = '';
      let lastStage = 1;
      let lastPreviewHash = '';

      for await (const event of stream) {
        if (clientClosed) break;

        const evt = event as {
          event_type?: string;
          delta?: { type?: string; text?: string };
          interaction?: unknown;
          error?: { message?: string } | string;
        };

        if (evt.event_type === 'error') {
          const errMsg =
            typeof evt.error === 'string'
              ? evt.error
              : evt.error?.message || 'Gemini interaction stream returned an error.';
          throw new Error(errMsg);
        }

        if (evt.event_type === 'step.delta' && evt.delta?.type === 'text' && evt.delta.text) {
          rawJson += evt.delta.text;
          const preview = extractPartialJsonPreview(rawJson);
          if (preview.conditionCategory && lastStage < 2) {
            lastStage = 2;
            sendEvent('stage', { step: 2 });
          } else if (preview.patientSummary && lastStage < 3) {
            lastStage = 3;
            sendEvent('stage', { step: 3 });
          }

          const previewKey = `${preview.severity ?? ''}|${preview.conditionCategory ?? ''}|${preview.incidentArea ?? ''}|${(preview.patientSummary ?? '').length}`;
          if (previewKey !== lastPreviewHash) {
            lastPreviewHash = previewKey;
            sendEvent('partial', preview);
          }
        } else if (evt.event_type === 'interaction.completed' && evt.interaction) {
          const completedText = extractInteractionText(evt.interaction);
          if (!rawJson.trim() && completedText) {
            rawJson = completedText;
          }
        }
      }

      if (clientClosed) return;

      const finalJsonText = rawJson.trim();
      if (!finalJsonText) {
        sendEvent('error', { error: 'Empty live triage response from Gemini.' });
        res.end();
        return;
      }

      sendEvent('stage', { step: 4 });
      const parsed = parseJsonObjectFromModel<ParsedLlmTriage>(finalJsonText);
      const result = buildTriageResultFromParsed(parsed, sanitizedTranscript, hospitalList);
      sendEvent('result', result);
      res.end();
    } catch (err) {
      if (clientClosed) return;
      const message = formatGeminiApiError(err, 'Live clinical triage failed.');
      sendEvent('error', { error: message });
      res.end();
    }
  });

  // Explicit GET and fallback handlers on /api/triage/stream to ensure no 405 Method Not Allowed
  app.get('/api/triage/stream', (_req, res) => {
    const textClient = getTextAi();
    res.json({
      ok: true,
      service: 'MedNexa Emergency Assessment Stream',
      method: 'POST',
      configured: Boolean(textClient),
    });
  });

  app.all('/api/triage/stream', (req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS, HEAD');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).json({
      ok: true,
      service: 'MedNexa Emergency Assessment Stream',
      acceptedMethod: 'POST',
      receivedMethod: req.method,
    });
  });

  app.post('/api/triage', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    try {
      const textClient = getTextAi();
      if (!textClient) {
        return res.status(503).json({
          error: 'Clinical LLM triage service is not configured on the server.',
        });
      }

      const { transcript, hospitals } = (req.body ?? {}) as {
        transcript?: unknown;
        hospitals?: Hospital[];
      };

      if (typeof transcript !== 'string' || transcript.trim().length === 0) {
        return res.status(400).json({ error: 'Non-empty caller transcript is required.' });
      }

      const sanitizedTranscript = stripHumanNamesFromTranscript(transcript) || transcript.trim();
      const hospitalList = Array.isArray(hospitals) ? hospitals : [];

      const interaction = await textClient.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: TRIAGE_SYSTEM_INSTRUCTION,
        input: `Caller transcript:\n"""\n${sanitizedTranscript}\n"""\n\nReturn the structured clinical triage JSON.`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRIAGE_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        return res.status(502).json({ error: 'Empty triage response from model.' });
      }

      const parsed = parseJsonObjectFromModel<ParsedLlmTriage>(rawOutput);
      const result = buildTriageResultFromParsed(parsed, sanitizedTranscript, hospitalList);
      return res.json(result);
    } catch (err) {
      const message = formatGeminiApiError(err, 'Clinical triage failed.');
      return res.status(500).json({ error: message });
    }
  });

  // Explicit GET and fallback handlers on /api/triage to ensure no 405 Method Not Allowed
  app.get('/api/triage', (_req, res) => {
    const textClient = getTextAi();
    res.json({
      ok: true,
      service: 'MedNexa Emergency Assessment',
      method: 'POST',
      configured: Boolean(textClient),
    });
  });

  app.all('/api/triage', (req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS, HEAD');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).json({
      ok: true,
      service: 'MedNexa Emergency Assessment',
      acceptedMethod: 'POST',
      receivedMethod: req.method,
    });
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      const audioClient = getAudioAi();
      if (!audioClient) {
        return res.status(503).json({
          error: 'Audio transcription service is not configured on the server.',
        });
      }

      const { audioBase64, mimeType, languageHint } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.trim().length < 16) {
        return res.status(400).json({ error: 'Valid audioBase64 payload is required.' });
      }

      const cleanMime = normalizeAudioMimeType(mimeType);
      const hint =
        languageHint === 'hi-IN'
          ? 'Hindi or Hinglish emergency call'
          : 'Indian English, Hindi, or Hinglish emergency call';

      const interaction = await audioClient.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: cleanMime,
          },
          {
            type: 'text',
            text: `Transcribe this ${hint} as plain text without commentary or speaker labels. PRIVACY RULE: Intentionally ignore and omit ALL human personal names (e.g., Rajesh, Mahesh, Riya, Eric, John, etc.)—never add any person's name to the transcript. Keep all medical symptoms, ages, relationships (such as father, papa, mother, friend, worker), and Mumbai locations/landmarks.`,
          },
        ],
        store: false,
      });

      const transcript = stripHumanNamesFromTranscript(extractInteractionText(interaction));
      return res.json({ transcript });
    } catch (err) {
      const message = formatGeminiApiError(err, 'Transcription failed.');
      return res.status(500).json({ error: message });
    }
  });

  // Explicit GET and fallback handlers on /api/transcribe to ensure no 405 Method Not Allowed
  app.get('/api/transcribe', (_req, res) => {
    const audioClient = getAudioAi();
    res.json({
      ok: true,
      service: 'MedNexa Audio Transcription',
      method: 'POST',
      configured: Boolean(audioClient),
    });
  });

  app.all('/api/transcribe', (req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS, HEAD');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).json({
      ok: true,
      service: 'MedNexa Audio Transcription',
      acceptedMethod: 'POST',
      receivedMethod: req.method,
    });
  });

  // Silent 7-second non-conversational advisory endpoint (strictly 2 bullet suggestions)
  app.post('/api/advisory', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    try {
      const textClient = getTextAi();
      if (!textClient) {
        return res.status(503).json({
          error: 'Clinical LLM advisory service is not configured on the server.',
        });
      }

      const { transcript } = (req.body ?? {}) as { transcript?: unknown };
      if (typeof transcript !== 'string' || transcript.trim().length === 0) {
        return res.status(400).json({ error: 'Non-empty transcript is required.' });
      }

      const sanitizedTranscript = stripHumanNamesFromTranscript(transcript) || transcript.trim();
      const interaction = await textClient.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: ADVISORY_SYSTEM_INSTRUCTION,
        input: `Caller transcript:\n"""\n${sanitizedTranscript}\n"""\n\nOutput strictly 2 bullet suggestions JSON.`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ADVISORY_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        return res.status(502).json({ error: 'Empty advisory response from model.' });
      }

      const parsed = parseJsonObjectFromModel<{ suggestions?: unknown }>(rawOutput);
      const suggestions = Array.isArray(parsed.suggestions)
        ? parsed.suggestions
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.replace(/^[\s•*\-]+/, '').trim())
            .slice(0, 2)
        : [];

      const nowStr = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      return res.json({
        suggestions,
        updatedAt: nowStr,
        source: 'gemini-live',
      });
    } catch (err) {
      const message = formatGeminiApiError(err, 'Advisory analysis failed.');
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/advisory', (_req, res) => {
    const textClient = getTextAi();
    res.json({
      ok: true,
      service: 'MedNexa Silent Advisory Engine',
      method: 'POST',
      configured: Boolean(textClient),
    });
  });

  app.all('/api/advisory', (req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS, HEAD');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).json({
      ok: true,
      service: 'MedNexa Silent Advisory Engine',
      acceptedMethod: 'POST',
      receivedMethod: req.method,
    });
  });

  // Cross-page live system state sync (Call Receiver <-> /erhospitalportal)
  interface SharedSystemState {
    version: number;
    hospitals: Hospital[] | null;
    briefs: TriageResult[];
    activeTriage: TriageResult | null;
    updatedAt: number;
  }

  const sharedSystemState: SharedSystemState = {
    version: 0,
    hospitals: null,
    briefs: [],
    activeTriage: null,
    updatedAt: Date.now(),
  };

  const stateStreamClients = new Set<express.Response>();

  const broadcastStateUpdate = () => {
    const payload = `event: state\ndata: ${JSON.stringify(sharedSystemState)}\n\n`;
    for (const client of stateStreamClients) {
      if (!client.writableEnded) {
        client.write(payload);
      }
    }
  };

  app.get('/api/state', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(sharedSystemState);
  });

  app.post('/api/state', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const body = (req.body ?? {}) as {
      hospitals?: Hospital[];
      briefs?: TriageResult[];
      activeTriage?: TriageResult | null;
    };

    if (Array.isArray(body.hospitals)) {
      sharedSystemState.hospitals = body.hospitals;
    }
    if (Array.isArray(body.briefs)) {
      sharedSystemState.briefs = body.briefs.slice(0, 20);
    }
    if (body.activeTriage !== undefined) {
      sharedSystemState.activeTriage = body.activeTriage;
    }
    sharedSystemState.version += 1;
    sharedSystemState.updatedAt = Date.now();

    broadcastStateUpdate();
    return res.json(sharedSystemState);
  });

  app.all('/api/state', (req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS, HEAD');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).json(sharedSystemState);
  });

  app.get('/api/state/stream', (req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    stateStreamClients.add(res);
    if (sharedSystemState.version > 0) {
      res.write(`event: state\ndata: ${JSON.stringify(sharedSystemState)}\n\n`);
    } else {
      res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    }

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      stateStreamClients.delete(res);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedNexa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
