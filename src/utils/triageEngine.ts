import type { BedField, Hospital, Severity, TriageResult } from '../types/triage';
import { classifyNonThreateningCautionCase } from './cautionPolicy';
import { matchCompatibleHospital } from './hospitalMatcher';
import { stripHumanNamesFromTranscript } from './privacySanitizer';

function extractLocationHint(lower: string): string | null {
  if (/kanjurmarg/.test(lower)) return 'Kanjurmarg';
  if (/powai|hiranandani/.test(lower)) return 'Powai / Hiranandani Gardens';
  if (/bhandup|lbs/.test(lower)) return 'Bhandup (LBS Marg)';
  if (/iit|main gate/.test(lower)) return 'IIT Bombay Main Gate';
  if (/mulund/.test(lower)) return 'Mulund';
  if (/thane/.test(lower)) return 'Thane';
  if (/sion/.test(lower)) return 'Sion';
  if (/parel/.test(lower)) return 'Parel';
  if (/bandra/.test(lower)) return 'Bandra';
  if (/vikhroli/.test(lower)) return 'Vikhroli';
  if (/andheri/.test(lower)) return 'Andheri';
  if (/dadar/.test(lower)) return 'Dadar';
  if (/kurla/.test(lower)) return 'Kurla';
  if (/ghatkopar/.test(lower)) return 'Ghatkopar';
  return null;
}

function isInappropriateOrNonEmergency(raw: string): { invalid: boolean; reason: string } {
  const trimmed = (raw || '').trim();
  const lower = trimmed.toLowerCase();

  if (trimmed.length < 8 || /^[^a-zA-Z\u0900-\u097F]+$/.test(trimmed)) {
    return {
      invalid: true,
      reason:
        'Insufficient clinical telemetry. Caller must provide anatomical symptoms, mechanism of injury, or geographic landmark.',
    };
  }

  const nonMedicalPattern =
    /\b(joke|weather|recipe|pizza|burger|biryani|cricket|score|movie|ticket|song|lyrics|poem|essay|code|python|javascript|homework|assignment|bitcoin|crypto|stock|prank|timepass|test call|testing 123|asdf|qwerty|fuck|shit|bitch|chutiya|bc|mc|idiot|stupid)\b/;

  const hasMedicalContext =
    /\b(chest|dard|pain|pains|ache|aching|hurting|backache|stomach ache|tummy ache|sore|soreness|unwell|sick|sickness|ill|upset|malaise|queasy|discomfort|tired|fatigue|under the weather|heart|cardiac|cancer|tumor|tumour|metastatic|chemo|chemotherapy|stage\s*[1-4]|burn|blast|fire|aag|fracture|broken|concussion|bleed|bleeding|blood|khoon|accident|stroke|paralyz(?:e|ed|ing)?|paralys(?:is|ed)|hemiplegia|hemiparesis|droop|drooping|drool|drooling|foam|foaming|froth|frothing|seizure|seizing|convuls(?:ion|ing)|shaking|tremor|fits|mirgi|unconscious|unresponsive|behosh|faint|fainted|fainting|collaps(?:e|ed)|saans|breath|breathing|asthma|choking|poison|zeher|snake|saamp|cobra|viper|krait|dog|kutta|bite|katna|kaata|monkey|cat|rabies|sting|scorpion|bichhoo|drown|doob|heatstroke|loo|sugar|diabetic|hypoglycemia|dka|vomit|vomiting|vomited|puking|hematemesis|melena|diarrhea|dehydration|fever|feverish|bukhar|overdose|pregnant|labor|delivery|injury|injuries|hurt|wound|wounds|laceration|abrasion|scrape|scrapes|scraped|scratch|scratches|scratched|skinned|superficial|blister|blisters|splinter|splinters|bump|bumps|strain|sprain|cramp|cramps|jammed|nosebleed|chakkar|dizzy|dizziness|lightheaded|vertigo|bp|hypertension|palpitation|palpitations|patient|hospital|doctor|emergency|medical|medical center|trauma|shock|allergy|anaphylaxis|hives|swelling|swollen|fall|slip|slid|cyclist|worker|papa|mummy|child|baby|electrocut|shocked|current|cold|cough|coughing|sneezing|runny nose|stuffy nose|congestion|sinus|sore throat|body ache|aches|stubbed|toe|paper cut|papercut|cut|cuts|bruise|bruises|bruised|bandage|hangover|drank|nausea|nauseous|iv fluid|fluids|sunburn|bug bite|rash|itch|itchy|itching|taxi|ride|clinic|appointment|visit|waiting room|refill|pill|pills|pharmacy|medicine|medication|catheter|blocked|feeding tube|tube|lifting|lift|couch|chair|dementia|caregiver|exhaust|respite|overnight|panic|anxiety|anxious|urine|reflux|indigestion|acid|heartburn|spicy|asleep|numb|numbness|tingling|weak|weakness|droop|slur|slurred|slurring|speech|aphasia|confusion|confused|vision|blurred|headache|migraine|toothache|earache|constipation)\b/.test(
      lower
    );

  if (nonMedicalPattern.test(lower) && !hasMedicalContext) {
    return {
      invalid: true,
      reason:
        'No action taken. Non-important or prank communication flagged during intake screening — no ambulance dispatched.',
    };
  }

  if (!hasMedicalContext) {
    return {
      invalid: true,
      reason:
        'No action taken. Caller did not report any medical issue or symptom — no ambulance dispatched.',
    };
  }

  return { invalid: false, reason: '' };
}

export function runLocalTriage(rawInput: string, hospitals: Hospital[]): TriageResult {
  const transcript = stripHumanNamesFromTranscript(rawInput);
  const nowStr = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const invalidCheck = isInappropriateOrNonEmergency(transcript);
  if (invalidCheck.invalid) {
    return {
      id: `triage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      severity: 'INVALID',
      ambulanceTier: 'NONE',
      ambulanceId: 'NO-DISPATCH',
      requiredUnit: 'No Action Taken',
      requiredBedField: 'General_Beds',
      conditionCategory: 'No Action Taken — Non-Important / Unrelated Call',
      patientSummary: invalidCheck.reason,
      redFlags: ['No medical issue detected', 'Non-important / unrelated call', 'No action taken'],
      copilotQuestions: [
        'Verify emergency intent directly: "Is a patient currently experiencing any medical issue, injury, pain, or symptom?"',
        'ADVISORY: No action taken for non-medical / prank calls; keep line clear for medical cases.',
      ],
      requiredPrep: ['No Action Taken', 'No ER Bed Allocated'],
      assignedHospital: null,
      bypassedHospitals: [],
      bedLocked: false,
      bedNote: 'No action taken — no ambulance dispatched or hospital bed allocated',
      rawTranscript: transcript,
      timestamp: nowStr,
      source: 'local-fallback',
    };
  }

  const lower = (transcript || '').toLowerCase();
  const locationHint = extractLocationHint(lower);
  const ageMatch = transcript.match(/\b(\d{1,2})\s*(?:yr|yrs|year|years|sal|saal)\b/i);
  const ageTag = ageMatch && Number(ageMatch[1]) > 0 && Number(ageMatch[1]) < 110 ? `${ageMatch[1]}y` : null;

  const isDogOrAnimalBite = /\b(dog|kutta|stray|puppy|monkey|bandar|cat|billi|animal)\b.*\b(bite|bit|kat|kaat|maul|scratch|lacerat)|\b(bite|bit|kaat|maul)\b.*\b(dog|kutta|stray|monkey|bandar|cat|animal)\b|rabies/.test(
    lower
  );
  const isSnakeBite = /\b(snake|saamp|cobra|viper|krait|russell|serpent)\b/.test(lower);
  const isScorpionSting = /\b(scorpion|bichhoo|bee sting|wasp|hornet)\b/.test(lower);
  const cautionOverride = classifyNonThreateningCautionCase(transcript);
  const isBurn = /burn|blast|cylinder|fire|aag|jalkar|40%|thermal|scald|acid|electric|electrocut/.test(lower) && !/sunburn|heartburn|acid reflux|mild burn|minor burn|small burn|first[- ]degree burn|superficial burn/.test(lower);
  const isCardiac = /chest|cardiac|heart|left arm|paseena|sweat|stemi|angina|seene|palpitation|bp high|hypertensive/.test(lower) && !/panic attack|medication refill|ran out of.*bp|blood pressure.*refill|acid reflux|mild indigestion/.test(lower);
  const isNeuro = /stroke|paralyz(?:e|ed|ing)?|paralys(?:is|ed)|hemiplegia|hemiparesis|lakwa|face droop|facial droop|drooping|drool(?:ing)?|foam(?:ing)?|froth(?:ing)?|arm drift|arm weakness|cannot lift|cannot move|unable to move|one side|slurred|slurring|aphasia|be-fast|seizure|seizing|convuls(?:ion|ing)|fits|mirgi|head injury|sar par chot|unconscious|unresponsive|behosh|faint(?:ed|ing)?|collaps(?:e|ed)|meningitis/.test(lower);
  const isDrowning = /\b(drown|doob|submers|pool|sea|river|lake|water aspirated)\b/.test(lower);
  const isHeatstroke = /\b(heatstroke|heat stroke|sunstroke|loo|hyperthermia|high temp)\b/.test(lower);
  const isPoison = /poison|zeher|overdose|pesticide|rat kill|organophosphate|acid ingest|phenyl|harpic/.test(lower);
  const isObstetric = /pregnant|pregnancy|labor|labour|delivery|garbhvati|eclampsia|postpartum|bleeding pregnant/.test(lower);
  const isRespiratory = /saans|breath|asthma|copd|choking|hypoxia|oxygen|wheez|anaphylaxis|throat swell|stridor/.test(lower) && !/no trouble breathing|zero.*breathing|not.*trouble breathing/.test(lower);
  const isGiOrMetabolic = /hematemesis|blood vomit|khoon ki ulti|melena|severe abdomen|appendic|dka|ketone|hypoglycemia|low sugar|sugar drop/.test(lower);
  const isSevereTrauma = /heavy bleed|khoon|highway|crush|amput|polytrauma|car crash|bike accident|run over|stab|knife|gunshot/.test(lower);
  const isMinorTrauma = /fracture|wrist|ankle|bone|haddi|scrape|sprain|fall|slip|cyclist|cut|wound|dislocat/.test(lower);

  let severity: Severity = 'URGENT';
  let ambulanceTier: 'ALS-ICU' | 'BLS' = 'BLS';
  let conditionCategory = 'Undifferentiated Acute Medical Presentation';
  let requiredUnit = 'Emergency Resuscitation & Acute Medicine';
  let requiredBedField: BedField = 'General_Beds';
  let patientSummary = `Acute medical presentation${locationHint ? ` near ${locationHint}` : ''}${
    ageTag ? ` (patient age ~${ageTag})` : ''
  }; requires primary survey (ABCDE), hemodynamic profiling, and physician evaluation.`;
  let redFlags: string[] = ['Undifferentiated acute syndrome', 'Hemodynamic & SpO2 monitoring indicated'];
  let copilotQuestions: string[] = [
    'Assess AVPU/GCS responsiveness, respiratory rate, and presence of cyanosis or diaphoresis.',
    'Confirm symptom onset timeline, vital-sign trends if measured, and pertinent comorbidities (DM, HTN, CAD, asthma).',
    'Advise caller to keep the patient in a position of comfort, loosen constrictive clothing, and avoid oral intake (NPO).',
    'Verify exact gate, floor, or nearby landmark for unobstructed ambulance stretcher ingress.',
  ];
  let requiredPrep: string[] = [
    'Triage Resuscitation Bay & Multiparameter Monitor',
    'Large-Bore IV Cannulation & Point-of-Care Labs',
    'General ER Bed Allocated',
  ];
  let needsCathLab = false;
  let needsNeuroIcu = false;
  let ambulanceId = 'MH-01-BL-2048';

  if (cautionOverride) {
    severity = cautionOverride.severity;
    ambulanceTier = cautionOverride.ambulanceTier;
    conditionCategory = cautionOverride.conditionCategory;
    requiredUnit = cautionOverride.requiredUnit;
    requiredBedField = cautionOverride.requiredBedField;
    patientSummary = `${cautionOverride.patientSummaryNote}${
      locationHint ? ` Location: ${locationHint}.` : ''
    }${ageTag ? ` Patient age ~${ageTag}.` : ''}`;
    redFlags = cautionOverride.redFlags;
    copilotQuestions = cautionOverride.copilotQuestions;
    requiredPrep = cautionOverride.requiredPrep;
    ambulanceId = cautionOverride.ambulanceId;
  } else if (isSnakeBite) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'Ophidism / Suspected Venomous Snakebite Envenomation';
    requiredUnit = 'Medical ICU + Toxicology & ASV Protocol';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Suspected venomous snakebite envenomation${locationHint ? ` near ${locationHint}` : ''}${
      ageTag ? ` (${ageTag})` : ''
    }; high risk of neurotoxic bulbar/respiratory paralysis (ptosis, dysphagia) or venom-induced consumption coagulopathy (VICC).`;
    redFlags = [
      'Potential neurotoxic / hemotoxic envenomation',
      'Bulbar palsy & diaphragmatic paralysis risk',
      'Coagulopathy / hemorrhagic diathesis risk',
    ];
    copilotQuestions = [
      'Assess for neurotoxic signs: drooping eyelids (ptosis), slurred speech, dysphagia, or progressive dyspnea.',
      'Check local wound for progressive edema, hemorrhagic blisters, oozing from fang punctures, or hematuria.',
      'ADVISORY: Immobilize the bitten limb at or below heart level with a rigid splint; keep patient completely supine and calm.',
      'CONTRAINDICATION ADVISORY: Do NOT apply a tight arterial tourniquet, incise/cut the fang site, suck venom, or apply herbal pastes.',
      'Note snake morphology/color from a safe distance ONLY — never attempt to capture or kill the snake.',
    ];
    requiredPrep = [
      'Polyvalent Anti-Snake Venom (ASV) & Anaphylaxis Kit',
      '20-Minute Whole Blood Clotting Test (20WBCT) & Coag Panel',
      'Endotracheal Intubation & Mechanical Ventilator Standby',
      'Neostigmine + Atropine Neurotoxic Protocol',
    ];
    ambulanceId = 'MH-01-EM-1096';
  } else if (isDogOrAnimalBite) {
    const isSevereBite = /deep|heavy bleed|face|neck|head|multiple|child|baby|maul|unconscious|arterial/.test(lower);
    severity = isSevereBite ? 'CRITICAL' : 'URGENT';
    ambulanceTier = isSevereBite ? 'ALS-ICU' : 'BLS';
    conditionCategory = isSevereBite
      ? 'WHO Category III Animal Bite — High-Risk Mauling & Hemorrhage'
      : 'WHO Category II/III Canine / Animal Bite — Rabies Prophylaxis';
    requiredUnit = isSevereBite
      ? 'Trauma Resuscitation + Rabies Immunoglobulin (RIG) Bay'
      : 'Acute Trauma ER + Anti-Rabies & Tetanus Prophylaxis';
    requiredBedField = isSevereBite ? 'ICU_Beds' : 'General_Beds';
    patientSummary = `${
      /monkey|bandar/.test(lower) ? 'Primate' : /cat|billi/.test(lower) ? 'Feline' : 'Canine (dog)'
    } bite injury${locationHint ? ` near ${locationHint}` : ''}${
      ageTag ? ` (${ageTag})` : ''
    }; requires wound debridement, hemostasis, and WHO Category III Rabies Immunoglobulin (RIG) + ARV stratification.`;
    redFlags = isSevereBite
      ? ['WHO Category III transdermal exposure', 'Active arterial/venous hemorrhage', 'High-risk head/neck/vascular zone']
      : ['WHO Category III transdermal exposure', 'Polymicrobial Pasteurella/anaerobic infection risk', 'Rabies PEP time-critical'];
    copilotQuestions = [
      'Determine anatomical bite site (face/neck/hands carry fastest neural rabies transit), wound depth, and active pulsatile bleeding.',
      'ADVISORY: Immediately irrigate the wound continuously under running tap water with soap/detergent for a full 15 minutes.',
      'CONTRAINDICATION ADVISORY: Do NOT apply turmeric, chilli powder, oil, lime, or adhesive bandages, and do NOT tightly suture puncture wounds.',
      'Confirm whether the animal was a stray/unvaccinated dog or provoked pet, and check patient Tetanus Toxoid (TT) immunization history.',
    ];
    requiredPrep = [
      '15-Min High-Volume Normal Saline / Povidone-Iodine Irrigation',
      'Equine/Human Rabies Immunoglobulin (ERIG/HRIG) + ARV Dose 0',
      'Tetanus Toxoid (Td/TT) & Amoxicillin-Clavulanate Coverage',
      isSevereBite ? 'Surgical Hemostasis & Trauma ICU Bed' : 'Sterile Open Wound Dressing (Avoid Primary Closure)',
    ];
    ambulanceId = isSevereBite ? 'MH-01-EM-1091' : 'MH-01-BL-2044';
  } else if (isScorpionSting) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'Scorpion Envenomation — Suspected Autonomic Storm';
    requiredUnit = 'Medical ICU + Vasodilator / Prazosin Protocol';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Scorpion sting envenomation${locationHint ? ` near ${locationHint}` : ''}; risk of catecholamine-induced autonomic storm, hypertensive crisis, myocarditis, and acute pulmonary edema.`;
    redFlags = ['Autonomic storm risk', 'Acute pulmonary edema risk', 'Severe neuropathic sting pain'];
    copilotQuestions = [
      'Check for profuse sweating, hypersalivation, priapism, cold extremities, tachycardia, or frothy sputum.',
      'ADVISORY: Keep patient supine/semi-reclined, immobilize the stung extremity, and monitor breathing continuously.',
      'Confirm time elapsed since sting and pediatric vs. adult weight class for ICU prazosin dosing.',
    ];
    requiredPrep = [
      'Oral Prazosin / Alpha-Blocker Autonomic Storm Protocol',
      'Continuous ECG & SpO2 Telemetry',
      'NIV / BiPAP Pulmonary Edema Readiness',
    ];
    ambulanceId = 'MH-01-EM-1097';
  } else if (isBurn) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    const isElectrical = /electric|electrocut|current/.test(lower);
    const isChemical = /acid|chemical/.test(lower);
    conditionCategory = isElectrical
      ? 'High-Voltage Electrical Trauma & Occult Myonecrosis'
      : isChemical
      ? 'Chemical Burn & Corrosive Cutaneous/Ocular Injury'
      : 'Major Thermal / LPG Blast Burns (~40% TBSA)';
    requiredUnit = 'Specialized Burn ICU + Crystalloid Resuscitation';
    requiredBedField = 'Burn_Beds';
    patientSummary = isElectrical
      ? `Electrical contact injury${locationHint ? ` at ${locationHint}` : ''}; high risk of ventricular dysrhythmia, rhabdomyolysis, and deep compartment syndrome.`
      : isChemical
      ? `Corrosive chemical burn exposure${locationHint ? ` at ${locationHint}` : ''}; mandates continuous high-volume decontamination and burn ICU management.`
      : `Adult worker with ~40% TBSA deep partial-to-full thickness thermal burns post LPG cylinder blast${
          locationHint ? ` near ${locationHint}` : ''
        }; early hypovolemic burn shock and inhalation injury risk.`;
    redFlags = isElectrical
      ? ['Ventricular arrhythmia risk', 'Occult deep tissue myonecrosis', 'Exit/entry burn assessment needed']
      : ['~40% TBSA deep thermal burns', 'Hypovolemic burn shock', 'Supraglottic inhalation airway edema risk'];
    copilotQuestions = [
      'Assess airway thermal injury indicators: singed nasal hair, carbonaceous sputum, hoarse voice, or inspiratory stridor.',
      'ADVISORY: Ensure power/gas source is isolated; irrigate thermal or chemical burns with clean cool water (never ice) for 15–20 minutes.',
      'CONTRAINDICATION ADVISORY: Do NOT peel adherent clothing, burst blisters, or apply toothpaste, butter, or ointments.',
      'Confirm approximate burn body surface area and whether incident occurred inside an enclosed space (CO/cyanide toxicity risk).',
    ];
    requiredPrep = [
      'Dedicated Positive-Pressure Burn Isolation Bay',
      'Parkland Formula Ringer Lactate Resuscitation',
      'Early Endotracheal Intubation & Sterile Burn Dressing Kit',
    ];
    ambulanceId = 'MH-01-EM-1092';
  } else if (isCardiac) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    needsCathLab = true;
    conditionCategory = 'Suspected Acute Coronary Syndrome (ACS / STEMI)';
    requiredUnit = 'Coronary Care ICU + 24x7 Primary PCI Cath Lab';
    requiredBedField = 'ICU_Beds';
    patientSummary = `${
      ageTag ? `${ageTag} ` : '58-year-old '
    }${/diabetic|sugar/.test(lower) ? 'diabetic ' : ''}patient presenting with retrosternal crushing chest pain, left-brachial radiation, and autonomic diaphoresis${
      locationHint ? ` near ${locationHint}` : ''
    } — high pretest probability for acute STEMI.`;
    redFlags = [
      'Retrosternal ischemic chest pain',
      'Left-arm autonomic radiation',
      'Diaphoresis & sympathetic surge',
      ...(/diabetic|sugar/.test(lower) ? ['Diabetic silent-ischemia risk factor'] : ['High-risk ACS presentation']),
    ];
    copilotQuestions = [
      'Verify exact pain onset time, dyspnea, syncope/presyncope, or previous history of coronary stenting/CABG.',
      'ADVISORY: Keep patient completely at rest in semi-Fowler (45°) position — forbid walking or stair descent.',
      'MEDICATION ADVISORY: If patient is alert, not allergic to NSAIDs, and has no active GI bleed, ask if 300mg non-enteric Aspirin (chewed) is available.',
      'CONTRAINDICATION ADVISORY: Do NOT administer sublingual nitrates if patient took PDE-5 inhibitors or appears hypotensive/clammy.',
      'Confirm residential gate/elevator access so ALS crew can bring 12-lead ECG and biphasic defibrillator directly.',
    ];
    requiredPrep = [
      '24x7 Primary PCI Cath Lab Code STEMI Activation',
      'Pre-Hospital 12-Lead ECG & Biphasic Defibrillator',
      'Loading Dual Antiplatelet (DAPT) & Anticoagulation Protocol',
      'Cardiac ICU Telemetry Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-2084';
  } else if (isNeuro) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    needsNeuroIcu = true;
    const isSeizure = /seizure|seizing|fits|mirgi|convuls|foam|foaming|froth|frothing/.test(lower);
    const hasFocalStroke = /stroke|paralyz|paralys|hemiplegia|hemiparesis|face droop|facial droop|drooping|drool|arm drift|arm weakness|cannot lift|cannot move|unable to move|slur|aphasia|lakwa/.test(lower);
    const isHeadTrauma = /head injury|sar par chot/.test(lower);
    const hasOncologyCns = /cancer|tumor|tumour|metastatic/.test(lower);
    conditionCategory =
      isSeizure && hasFocalStroke
        ? 'Acute Code Stroke & Active Seizure (Status Epilepticus Hazard)'
        : isSeizure
        ? 'Status Epilepticus / Acute Convulsive Episode'
        : isHeadTrauma
        ? 'Moderate-to-Severe Traumatic Brain Injury (TBI)'
        : 'Acute Cerebrovascular Accident (CVA) — Code Stroke';
    requiredUnit = 'Neuro ICU + Urgent Non-Contrast CT Stroke Bay';
    requiredBedField = 'ICU_Beds';
    patientSummary =
      isSeizure && hasFocalStroke
        ? `Acute unilateral paralysis/facial drooling with active oral foaming/seizure activity${
            hasOncologyCns ? ' on background of Stage-4 malignancy (suspected intracranial / leptomeningeal emergency)' : ''
          }${locationHint ? ` near ${locationHint}` : ''}; immediate airway protection, anticonvulsant rescue, and Code Stroke Neuro ICU transfer mandated.`
        : isSeizure
        ? `Active or recurrent generalized tonic-clonic seizure${locationHint ? ` near ${locationHint}` : ''}; airway aspiration hazard and parenteral benzodiazepine protocol indicated.`
        : isHeadTrauma
        ? `Craniocerebral trauma with altered sensorium${locationHint ? ` near ${locationHint}` : ''}; mandates inline C-spine stabilization and emergent CT neuro-imaging.`
        : `Focal neurological deficit / acute encephalopathy${locationHint ? ` near ${locationHint}` : ''}; time-critical Code Stroke evaluation for IV thrombolysis / mechanical thrombectomy window.`;
    redFlags =
      isSeizure && hasFocalStroke
        ? [
            'Hemiplegia / focal facial droop or drooling',
            'Active oral foaming / seizure aspiration risk',
            ...(hasOncologyCns ? ['Malignancy CNS metastasis emergency'] : ['Time-critical Neuro ICU Stroke alert']),
          ]
        : isSeizure
        ? ['Refractory / recurrent seizure activity', 'Airway aspiration & hypoxia risk', 'Post-ictal GCS depression']
        : ['Focal neurological deficit (BE-FAST)', 'Altered sensorium / raised ICP risk', 'Time-critical CT Stroke protocol'];
    copilotQuestions = [
      'Confirm whether foaming/convulsions are continuous right now, breathing adequacy, and exact "Last Known Well" onset time.',
      'ADVISORY: Immediately turn patient onto left lateral recovery position to clear oral foaming/drooling secretions and prevent airway aspiration — do NOT put fingers or water in the mouth.',
    ];
    requiredPrep = [
      'Code Stroke Non-Contrast CT & CT-Angio Priority Slot',
      'Oropharyngeal Suction & Rapid Sequence Intubation (RSI) Kit',
      isSeizure ? 'IV Lorazepam / Levetiracetam Anticonvulsant Protocol' : 'Thrombolysis Window & INR/POC Glucose Screen',
      'Neuro ICU Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-2087';
  } else if (isDrowning) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'Submersion Injury / Near-Drowning Hypoxemia';
    requiredUnit = 'Medical ICU + Invasive Ventilation & ARDS Care';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Submersion / near-drowning event${locationHint ? ` near ${locationHint}` : ''}; high risk of acute hypoxemic respiratory failure, laryngospasm, and hypothermia.`;
    redFlags = ['Hypoxemia / pulmonary aspiration risk', 'Hypothermia & dysrhythmia risk', 'Potential C-spine diving trauma'];
    copilotQuestions = [
      'Confirm whether patient has been extricated from water, is spontaneously breathing, or has a palpable carotid pulse.',
      'ADVISORY: If unresponsive and not breathing normally, initiate immediate compression-and-rescue-breath CPR.',
      'CONTRAINDICATION ADVISORY: Do NOT attempt to press the abdomen to "drain water" from lungs — this induces vomiting and aspiration.',
      'Remove wet garments, wrap in dry blankets, and maintain C-spine alignment if diving trauma is suspected.',
    ];
    requiredPrep = [
      'High-Flow FiO2 1.0 + PEEP / Mechanical Ventilator',
      'Active Core Rewarming & Continuous Cardiac Telemetry',
      'Medical ICU Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-1094';
  } else if (isHeatstroke) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'Exertional / Classic Heatstroke (Hyperpyrexia + Encephalopathy)';
    requiredUnit = 'Medical ICU + Rapid Evaporative Cooling Bay';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Suspected severe heatstroke${locationHint ? ` near ${locationHint}` : ''}; hyperthermic CNS dysfunction risks multi-organ failure, DIC, and rhabdomyolysis.`;
    redFlags = ['Hyperpyrexia with CNS dysfunction', 'Anhidrosis / hypotension risk', 'Rhabdomyolysis & AKI hazard'];
    copilotQuestions = [
      'Assess if patient exhibits confusion, delirium, slurred speech, seizures, or hot dry skin.',
      'ADVISORY: Move patient immediately to shade/AC, remove outer layers, and initiate evaporative cooling with wet cloths + fanning.',
      'Apply cold packs to neck, axillae, and groin; avoid forcing oral fluids if mentation is altered.',
    ];
    requiredPrep = [
      'Chilled Normal Saline IV & Ice-Pack Axillary/Inguinal Cooling',
      'Core Rectal Thermometry & CK / Renal Panel',
      'Medical ICU Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-1093';
  } else if (isPoison) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = /organophosphate|pesticide|rat kill/.test(lower)
      ? 'Acute Organophosphate / Rodenticide Toxicology'
      : 'Acute Xenobiotic / Corrosive Ingestion Overdose';
    requiredUnit = 'Medical ICU + Clinical Toxicology Protocol';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Suspected toxic ingestion or pharmaceutical overdose${locationHint ? ` near ${locationHint}` : ''}; risk of cholinergic toxidrome, respiratory depression, or corrosive esophageal injury.`;
    redFlags = ['Acute xenobiotic toxidrome', 'Airway & CNS depression hazard', 'Organophosphate / corrosive toxicity'];
    copilotQuestions = [
      'Identify the exact chemical/tablet name, approximate ingested quantity, and time since exposure.',
      'Assess for cholinergic signs (excessive salivation, pinpoint pupils, bronchorrhea, vomiting) or depressed consciousness.',
      'CONTRAINDICATION ADVISORY: Do NOT induce vomiting (emesis) or administer salt water/milk, especially for acids, alkalis, or hydrocarbons.',
      'Instruct bystanders to bring the original bottle, blister pack, or label safely to the receiving ER team.',
    ];
    requiredPrep = [
      'Antidote Readiness (Atropine/Pralidoxime, Naloxone, or NAC)',
      'High-Suction Airway Cart & Ventilator Standby',
      'Medical ICU Toxicology Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-1096';
  } else if (isObstetric) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'Obstetric / Peripartum Emergency (High-Risk Maternal-Fetal)';
    requiredUnit = 'Obstetric ICU + Emergency Labor & NICU Bay';
    requiredBedField = 'ICU_Beds';
    patientSummary = `Acute obstetric emergency${locationHint ? ` near ${locationHint}` : ''}; requires rapid maternal hemodynamic stabilization, eclampsia prophylaxis, and OB-GYN/NICU readiness.`;
    redFlags = ['Maternal hemodynamic risk', 'Potential eclampsia / hemorrhage', 'Fetal distress priority'];
    copilotQuestions = [
      'Confirm gestational weeks, parity, and whether there is active vaginal hemorrhage, water breaking, or seizures/severe headache.',
      'ADVISORY: Position patient in Left Lateral Tilt (15–30°) to prevent aortocaval compression and maintain uteroplacental perfusion.',
      'Ask if delivery appears imminent (crowning/urge to push) so OB kit preparation can be prioritized.',
    ];
    requiredPrep = [
      'OB-GYN & Neonatology (NICU) Code Team Activation',
      'Uterotonics (Oxytocin/Tranexamic Acid) & IV MgSO4 Kit',
      'Cross-Matched Packed RBCs & Obstetric ICU Bed',
    ];
    ambulanceId = 'MH-01-EM-1098';
  } else if (isRespiratory) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    const isAnaphylaxis = /allergy|anaphylaxis|throat swell|stridor/.test(lower);
    conditionCategory = isAnaphylaxis
      ? 'Grade III/IV Anaphylaxis — Acute Laryngeal Edema'
      : 'Acute Hypoxemic Respiratory Distress / Bronchospasm';
    requiredUnit = 'Medical ICU + Non-Invasive / Invasive Ventilation';
    requiredBedField = 'ICU_Beds';
    patientSummary = isAnaphylaxis
      ? `Acute anaphylactic reaction with suspected upper-airway edema${locationHint ? ` near ${locationHint}` : ''}; immediate IM epinephrine and difficult airway protocol required.`
      : `Severe acute dyspnea / bronchospasm${locationHint ? ` near ${locationHint}` : ''}; high risk of hypercapnic respiratory fatigue and hypoxemia.`;
    redFlags = ['Acute dyspnea / tachypnea', 'Airway compromise / hypoxia hazard', 'Immediate bronchodilator / epinephrine need'];
    copilotQuestions = [
      'Check if patient can speak complete sentences, has audible stridor/wheezing, or exhibits perioral cyanosis.',
      'Identify recent allergen trigger (food, medication, insect sting) or history of asthma/COPD.',
      'ADVISORY: Keep patient upright in Tripod position; loosen collars and assist with prescribed SABA inhaler or EpiPen if available.',
      'CONTRAINDICATION ADVISORY: Do NOT force patient flat on their back if they have severe air hunger.',
    ];
    requiredPrep = [
      isAnaphylaxis ? 'IM Epinephrine 0.5mg (1:1000) + IV Antihistamine/Steroid' : 'High-Flow O2 & Continuous Bronchodilator Nebulization',
      'Video Laryngoscope & Difficult Airway Cart',
      'Medical ICU Ventilator Bed Allocated',
    ];
    ambulanceId = 'MH-01-EM-1095';
  } else if (isGiOrMetabolic) {
    const isCriticalGi = /hematemesis|blood vomit|khoon ki ulti|dka|unconscious|low sugar|hypoglycemia/.test(lower);
    severity = isCriticalGi ? 'CRITICAL' : 'URGENT';
    ambulanceTier = isCriticalGi ? 'ALS-ICU' : 'BLS';
    conditionCategory = /dka|sugar|hypoglycemia/.test(lower)
      ? 'Acute Glycemic Emergency (DKA / Severe Hypoglycemia)'
      : 'Acute GI Hemorrhage / Surgical Abdomen';
    requiredUnit = isCriticalGi ? 'Medical / Surgical ICU + Resuscitation' : 'Acute Medical & Surgical Evaluation Bay';
    requiredBedField = isCriticalGi ? 'ICU_Beds' : 'General_Beds';
    patientSummary = `Acute gastrointestinal or metabolic decompensation${locationHint ? ` near ${locationHint}` : ''}; mandates rapid hemodynamic volume support, capillary glucose check, and specialist evaluation.`;
    redFlags = isCriticalGi
      ? ['Upper/lower GI bleed or metabolic crisis', 'Hypovolemic / neuroglycopenic risk']
      : ['Acute abdominal pathology', 'Electrolyte & volume depletion'];
    copilotQuestions = [
      'Check capillary blood glucose if a glucometer is at home, and assess for dizziness/orthostasis upon sitting.',
      'Clarify character of emesis/stool (bright red blood vs. coffee-ground vs. melena) or localization of abdominal tenderness.',
      'ADVISORY: Keep patient strictly Nil Per Os (nothing by mouth) unless conscious and confirmed hypoglycemic (<70 mg/dL).',
    ];
    requiredPrep = [
      'Two Large-Bore IV Lines + Isotonic Crystalloid Bolus',
      'Stat POC Glucose, ABG/VBG, Serum Lactate & Cross-Match',
      isCriticalGi ? 'IV PPI / Octreotide & ICU Bed' : 'Surgical Ultrasound & General ER Bed',
    ];
    ambulanceId = isCriticalGi ? 'MH-01-EM-2089' : 'MH-01-BL-2046';
  } else if (isSevereTrauma) {
    severity = 'CRITICAL';
    ambulanceTier = 'ALS-ICU';
    conditionCategory = 'High-Energy Polytrauma / Active Hemorrhagic Shock';
    requiredUnit = 'Level-1 Trauma ICU + Surgical Resuscitation';
    requiredBedField = 'ICU_Beds';
    patientSummary = `High-mechanism vehicular or penetrating trauma${locationHint ? ` near ${locationHint}` : ''}; high risk of Class II–IV hemorrhagic shock, occult visceral injury, and cervical instability.`;
    redFlags = ['High-mechanism polytrauma', 'Active hemorrhage / shock risk', 'Suspected thoraco-abdominal / C-spine injury'];
    copilotQuestions = [
      'Identify mechanism (e.g., high-speed collision, fall >3 meters, penetrating injury) and all bleeding sites.',
      'ADVISORY: Apply firm, continuous direct pressure over active bleeding with clean sterile cloth — do not remove soaked dressings, stack on top.',
      'CONTRAINDICATION ADVISORY: Maintain strict inline spinal immobilization — do NOT move or lift patient unless in immediate fire/traffic peril.',
      'Assess distal skin warmth, pallor, and respiratory effort for early signs of tension pneumothorax or shock.',
    ];
    requiredPrep = [
      'ATLS Trauma Resuscitation Bay + eFAST Ultrasound',
      'Massive Transfusion Protocol (MTP) & Tranexamic Acid (TXA)',
      'Cervical Collar, Pelvic Binder & Trauma ICU Bed',
    ];
    ambulanceId = 'MH-01-EM-1099';
  } else if (isMinorTrauma) {
    const isNoHeadInjury = /no head injury|completely conscious|talking normally/.test(lower);
    severity = isNoHeadInjury ? 'STABLE' : 'URGENT';
    ambulanceTier = 'BLS';
    conditionCategory = /wrist/.test(lower)
      ? 'Localized Appendicular Trauma — Suspected Distal Radius/Wrist Fracture'
      : 'Localized Orthopedic / Soft-Tissue Trauma';
    requiredUnit = 'Orthopedic & Acute Trauma ER';
    requiredBedField = 'General_Beds';
    patientSummary = `Alert, hemodynamically stable patient${locationHint ? ` near ${locationHint}` : ''} with localized extremity musculoskeletal trauma and superficial abrasions; zero neuro-trauma reported.`;
    redFlags = ['Suspected appendicular bone fracture', 'Superficial soft-tissue abrasion', 'Requires neurovascular intactness check'];
    copilotQuestions = [
      'Check distal neurovascular status: can patient wiggle fingers/toes, feel light touch, and are digits warm/pink?',
      'Verify whether any open bone/laceration overlays the fracture site (open vs. closed fracture classification).',
      'ADVISORY: Immobilize the injured limb gently with a padded makeshift splint or sling in position of comfort; apply wrapped ice.',
      'CONTRAINDICATION ADVISORY: Do NOT attempt to manually pull, realign, or massage the deformed joint, and keep patient NPO.',
    ];
    requiredPrep = [
      'Orthopedic Trauma Bay & Digital Radiography (X-Ray)',
      'Limb Splinting, Analgesia & Tetanus Prophylaxis',
      'General ER Bed Allocated',
    ];
    ambulanceId = 'MH-01-BL-2041';
  }

  const match = matchCompatibleHospital(hospitals, {
    requiredBedField,
    needsCathLab,
    needsNeuroIcu,
    transcript,
  });

  return {
    id: `triage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    severity,
    ambulanceTier,
    ambulanceId,
    requiredUnit,
    requiredBedField,
    conditionCategory,
    patientSummary,
    redFlags,
    copilotQuestions: copilotQuestions.slice(0, 2),
    requiredPrep,
    assignedHospital: match.assignedHospital,
    bypassedHospitals: match.bypassedHospitals,
    bedLocked: match.bedLocked,
    bedNote: match.bedNote,
    rawTranscript: transcript,
    timestamp: nowStr,
    incidentOrigin: match.incidentOrigin,
    assignedEtaMins: match.assignedEtaMins,
    etaByHospitalId: match.etaByHospitalId,
    source: 'local-fallback',
  };
}

export function generateLocalAdvisory(transcript: string): string[] {
  const clean = stripHumanNamesFromTranscript(transcript);
  if (!clean) return [];
  const assessed = runLocalTriage(clean, []);
  return assessed.copilotQuestions.slice(0, 2);
}
