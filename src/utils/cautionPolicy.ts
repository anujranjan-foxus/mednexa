import type { BedField, Severity, TriageResult } from '../types/triage';

export interface CautionTriageOverride {
  severity: 'STABLE' | 'URGENT';
  ambulanceTier: 'BLS';
  ambulanceId: string;
  requiredBedField: BedField;
  conditionCategory: string;
  requiredUnit: string;
  patientSummaryNote: string;
  redFlags: string[];
  copilotQuestions: string[];
  requiredPrep: string[];
}

export function hasTrueCriticalRedFlag(lower: string): boolean {
  const negatedAllergyOrBreathing =
    /no allergic|zero signs of an allergic|no trouble breathing|zero.*breathing|without.*breathing/.test(
      lower
    );

  const hasCardiacStemi =
    /(crushing chest|chest mein.*tez dard|left[- ]arm radiation|left arm mein pain|diaphoresis|paseena aa raha|cardiac arrest|heart stopped|no pulse)/.test(
      lower
    );

  const hasTrueStroke =
    /(face droop|facial droop|drooping|drool(?:ing)?|foam(?:ing)?|froth(?:ing)?|slurred|slurring|aphasia|cannot lift.*arm|cannot move|unable to move|arm drift|hemiparesis|hemiplegia|paralyz(?:e|ed|ing)?|paralys(?:is|ed)|\blakwa\b|be-fast|seizure|seizing|convuls(?:ion|ing)|\bfits\b|\bmirgi\b)/.test(
      lower
    );

  const hasMajorBurn =
    /(cylinder blast|lpg blast|40%.*burn|deep burns|full[- ]thickness|electrical burn|electrocuted|chemical burn|inhalation injury)/.test(
      lower
    ) && !/sunburn|heartburn|acid reflux|mild burn|minor burn|small burn|first[- ]degree burn|superficial burn/.test(lower);

  const hasAirwayAnaphylaxis =
    !negatedAllergyOrBreathing &&
    /(anaphylaxis|throat swell|stridor|choking|unable to breathe|gasping|cyanosis)/.test(lower);

  const hasHighAcuityEmergency =
    /(unconscious|unresponsive|collaps(?:e|ed)|\bbehosh\b|snakebite|\bsaamp\b|\bcobra\b|\bviper\b|\bkrait\b|scorpion|drown|\bdoob\b|heavy bleed|arterial bleed|khoon ki ulti|hematemesis|melena|gunshot|stabbed|amputat|polytrauma|organophosphate|pesticide|poison|\bzeher\b|overdose|eclampsia|postpartum hemorrhage|maul)/.test(
      lower
    );

  return (
    hasCardiacStemi ||
    hasTrueStroke ||
    hasMajorBurn ||
    hasAirwayAnaphylaxis ||
    hasHighAcuityEmergency
  );
}

export function classifyNonThreateningCautionCase(
  transcript: string
): CautionTriageOverride | null {
  const lower = (transcript || '').toLowerCase();
  if (!lower.trim() || hasTrueCriticalRedFlag(lower)) {
    return null;
  }

  const hasRabiesRiskScratchOrBite =
    /\b(dog|kutta|stray|puppy|monkey|bandar|cat|billi|rabies)\b.*\b(bite|bit|kat|kaat|maul|scratch|scratched|lacerat)|\b(bite|bit|kaat|maul|scratch|scratched)\b.*\b(dog|kutta|stray|monkey|bandar|cat|billi|animal)\b/.test(
      lower
    );

  const isMinorAilmentOrInjury =
    !hasRabiesRiskScratchOrBite &&
    /\b(common cold|mild cold|cold|cough|coughing|runny nose|stuffy nose|congestion|sinus|sneezing|dry cough|sore throat|body ache|body aches|low[- ]grade fever|mild fever|slight fever|feverish|over[- ]the[- ]counter|otc|stubbed toe|stubbed|paper cut|papercuts?|superficial bleed|superficial bleeding|minor bleeding|bleeding (?:slightly|a little|a tiny bit)|little blood|small bruise|small bruises|minor bruise|minor bruises|little bruise|tiny bruise|bruis(?:e|es|ed)|adhesive bandage|bandage|band-aid|hangover|drank too much|nausea|nauseous|upset stomach|stomach ache|tummy ache|(?:mild|slight|minor|little)\s+(?:stomach pain|abdominal pain|diarrhea|vomiting|nausea|pain|ache|soreness|swelling|bump|rash|itch|itching|hives|cramp|cramps)|feeling unwell|feel unwell|feeling sick|feel sick|under the weather|iv fluids|mild sunburn|sunburns?|mild burn|minor burn|small burn|first[- ]degree burn|superficial burn|bug bites?|skin irritation|mild rash|minor rash|itchy|itching|minor injury|normal injury|(?:very\s+)?(?:minor|small|tiny|little|slight|superficial|surface)\s+(?:cut|cuts|wound|wounds|laceration|lacerations|injury|injuries|scrape|scrapes|scratch|scratches|bump|bumps|bleed|bleeding)|minor abrasion|abrasions?|scrap(?:e|es|ed)|scratch(?:es|ed)?|skinned (?:knee|elbow|arm|leg|knuckle)|blisters?|splinters?|sprain|mild sprain|twisted ankle|pulled muscle|muscle strain|sore muscle|muscle cramp|jammed (?:finger|toe)|wrist fracture|finger cut|minor nosebleed|hurt my (finger|toe|ankle|knee|wrist|elbow|shoulder|arm|leg)|mild headache|toothache|earache|constipation|backache|back ache)\b/.test(
      lower
    );

  const isLogisticalWorkaround =
    /\b(free taxi|taxi|routine clinic|clinic appointment|medical center|visit someone|ride to|skipping the waiting|skip waiting|waiting room|seen immediately|medication refill|ran out of.*pills|ran out of.*medication|daily blood pressure|pain pills|pharmacy)\b/.test(
      lower
    );

  const isChronicOrCaregiver =
    /\b(urinary catheter|clogged.*catheter|blocked.*catheter|catheter|feeding tube|tube.*fell out|tube.*came out|lifting assistance|lift assist|slid off.*couch|slid off|slipped off|help.*back into.*chair|completely uninjured|uninjured|caregiver exhaustion|dementia|chronic illness|need a break|admit.*overnight)\b/.test(
      lower
    );

  const isAnxietyOrNormalBody =
    /\b(panic attack|panicking|anxiety attack|mimic.*heart attack|dark urine|mild dehydration|dehydration|acid reflux|mild indigestion|indigestion|heartburn|spicy food|leg fell asleep|fell asleep|sitting on it too long|general weakness|feeling weak)\b/.test(
      lower
    );

  if (
    !isMinorAilmentOrInjury &&
    !isLogisticalWorkaround &&
    !isChronicOrCaregiver &&
    !isAnxietyOrNormalBody
  ) {
    return null;
  }

  const hasMaskedCatastropheRisk =
    /\b(panic|anxiety|indigestion|reflux|heartburn|general weakness|feeling weak|weak|fell asleep|numb|dizzy|slid off)\b/.test(
      lower
    );

  return {
    severity: hasMaskedCatastropheRisk ? 'URGENT' : 'STABLE',
    ambulanceTier: 'BLS',
    ambulanceId: 'MH-01-BL-2042',
    requiredBedField: 'General_Beds',
    conditionCategory: hasMaskedCatastropheRisk
      ? 'Minor Trauma & Caution Assessment (Rule Out Silent Cardiac / Stroke)'
      : 'Minor Trauma & Non-Threatening Presentation — BLS Caution Dispatch',
    requiredUnit: 'Trauma & Acute General ER (BLS Evaluation)',
    patientSummaryNote: hasMaskedCatastropheRisk
      ? 'Non-critical complaint that cannot be visually cleared over the phone; BLS ambulance dispatched out of caution to rule out silent myocardial infarction or acute stroke.'
      : 'Non-life-threatening minor trauma / routine request; patient is non-critical and routed with a BLS ambulance to General Trauma ER for in-person vitals verification.',
    redFlags: hasMaskedCatastropheRisk
      ? [
          'Cannot visually verify patient by phone',
          'Screen for masked silent heart attack / stroke',
          'Non-critical BLS caution dispatch',
        ]
      : [
          'Minor / non-life-threatening complaint',
          'Trauma & General ER BLS dispatch',
          'Caution screening for occult acuity',
        ],
    copilotQuestions: [
      'Cannot visually assess patient over phone: ask immediately about chest pressure, jaw/arm pain, cold sweats (silent heart attack) and BE-FAST stroke signs (face droop, arm weakness, slurred speech).',
      'ADVISORY: BLS ambulance dispatched out of caution; keep patient seated comfortably at rest and notify immediately if breathing difficulty or confusion develops.',
    ],
    requiredPrep: [
      'Minor Trauma & General ER Triage Bay',
      'In-Person Vitals, 12-Lead ECG & Blood Glucose Screen',
      'General ER Bed Allocated',
    ],
  };
}

export function enforceNonCriticalTraumaPolicy(
  result: TriageResult,
  transcript: string
): TriageResult {
  const override = classifyNonThreateningCautionCase(transcript);
  if (!override) return result;

  const hasTraumaLabel = /trauma/i.test(result.conditionCategory ?? '');
  const hasTraumaUnit = /trauma/i.test(result.requiredUnit);

  return {
    ...result,
    severity: override.severity as Severity,
    ambulanceTier: 'BLS',
    ambulanceId:
      result.ambulanceTier === 'BLS' && result.ambulanceId.startsWith('MH-01-BL')
        ? result.ambulanceId
        : override.ambulanceId,
    requiredBedField: 'General_Beds',
    conditionCategory: hasTraumaLabel ? result.conditionCategory : override.conditionCategory,
    requiredUnit: hasTraumaUnit ? result.requiredUnit : override.requiredUnit,
    copilotQuestions:
      result.copilotQuestions.length >= 2 &&
      /heart|cardiac|stroke|face droop|silent/i.test(result.copilotQuestions.join(' '))
        ? result.copilotQuestions.slice(0, 2)
        : override.copilotQuestions,
    requiredPrep:
      result.requiredPrep.length > 0 ? result.requiredPrep : override.requiredPrep,
  };
}
