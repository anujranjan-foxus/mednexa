import type { Hospital, HospitalTreatment } from '../types/triage';

export interface TreatmentPresetDefinition {
  name: string;
  category: string;
  description: string;
}

export const DIVERSE_TREATMENT_PRESETS: TreatmentPresetDefinition[] = [
  {
    name: 'Primary PCI Cath Lab (Code STEMI)',
    category: 'Cardiology',
    description: '24x7 emergency percutaneous coronary intervention & stenting within 90 min door-to-balloon.',
  },
  {
    name: 'Acute Ischemic Stroke Thrombolysis (IV-tPA)',
    category: 'Neurology',
    description: 'Rapid IV alteplase/tenecteplase neuro-rescue protocol within 4.5h stroke therapeutic window.',
  },
  {
    name: 'Mechanical Thrombectomy & Endovascular Neuro',
    category: 'Neurology',
    description: 'Catheter-based clot aspiration/stent retriever for large vessel intracranial occlusions.',
  },
  {
    name: 'Advanced Burn Care & Skin Grafting Unit',
    category: 'Trauma & Burns',
    description: 'Sterile positive-pressure laminar burn ICU with biocovering & escharotomy capabilities.',
  },
  {
    name: 'Polytrauma Damage Control Resuscitation',
    category: 'Trauma & Burns',
    description: 'Emergency surgical stabilization, FAST ultrasound & damage-control thoracotomy.',
  },
  {
    name: 'Extracorporeal Membrane Oxygenation (ECMO)',
    category: 'Critical Care',
    description: 'Veno-arterial (VA) and veno-venous (VV) mechanical cardiopulmonary bypass life support.',
  },
  {
    name: 'Continuous Renal Replacement Therapy (CRRT)',
    category: 'Critical Care',
    description: '24/7 continuous venovenous hemodiafiltration for hemodynamically unstable acute renal failure.',
  },
  {
    name: 'Pediatric Intensive Care Unit (PICU)',
    category: 'Pediatrics',
    description: 'Dedicated pediatric critical care beds with specialized pediatric ventilatory management.',
  },
  {
    name: 'Neonatal ICU (NICU Level III)',
    category: 'Pediatrics',
    description: 'Extreme prematurity support, high-frequency oscillatory ventilation & nitric oxide therapy.',
  },
  {
    name: 'Hyperbaric Oxygen Therapy (HBOT)',
    category: 'Specialized',
    description: 'Pressurized multiplace oxygen chamber for severe CO poisoning, gas embolism & necrotizing fasciitis.',
  },
  {
    name: 'Toxicology & Snakebite Antivenom Unit',
    category: 'Emergency',
    description: 'Dedicated stock of polyvalent snake antivenom, atropine/pralidoxime & toxicology antidotes.',
  },
  {
    name: 'Emergency Blood Bank (O-Negative Rapid Release)',
    category: 'Emergency',
    description: 'Immediate uncrossmatched O-negative PRBCs & universal thawed plasma within 5 minutes.',
  },
  {
    name: 'Orthopedic Fracture Closed/Open Fixation',
    category: 'Trauma & Burns',
    description: 'Emergency reduction, external fixation and fluoroscopic pinning for unstable fractures.',
  },
  {
    name: 'Psychiatric Emergency & Crisis Stabilization',
    category: 'Specialized',
    description: 'Secure behavioral crisis room with acute psychiatric evaluation and chemical de-escalation.',
  },
  {
    name: 'Mass Casualty Hazmat Decontamination',
    category: 'Specialized',
    description: 'Warm-water external decontamination wash shower arrays and chemical barrier triage.',
  },
];

export function getDefaultTreatmentsForHospital(hospital: Partial<Hospital>): HospitalTreatment[] {
  const id = hospital.id ?? 'H1';
  const hasCath = Boolean(hospital.Has_Cath_Lab);
  const hasNeuro = Boolean(hospital.Has_Neuro_ICU);
  const hasBurns = (hospital.Burn_Beds ?? 0) > 0;

  return [
    {
      id: `${id}-treat-1`,
      name: 'Primary PCI Cath Lab (Code STEMI)',
      category: 'Cardiology',
      isProvided: hasCath,
    },
    {
      id: `${id}-treat-2`,
      name: 'Acute Ischemic Stroke Thrombolysis (IV-tPA)',
      category: 'Neurology',
      isProvided: hasNeuro || id === 'H1' || id === 'H6',
    },
    {
      id: `${id}-treat-3`,
      name: 'Mechanical Thrombectomy & Endovascular Neuro',
      category: 'Neurology',
      isProvided: hasNeuro && (id === 'H2' || id === 'H5' || id === 'H6'),
    },
    {
      id: `${id}-treat-4`,
      name: 'Advanced Burn Care & Skin Grafting Unit',
      category: 'Trauma & Burns',
      isProvided: hasBurns,
    },
    {
      id: `${id}-treat-5`,
      name: 'Polytrauma Damage Control Resuscitation',
      category: 'Trauma & Burns',
      isProvided: id === 'H4' || id === 'H5' || id === 'H2' || id === 'H3',
    },
    {
      id: `${id}-treat-6`,
      name: 'Continuous Renal Replacement Therapy (CRRT)',
      category: 'Critical Care',
      isProvided: id !== 'H4',
    },
    {
      id: `${id}-treat-7`,
      name: 'Extracorporeal Membrane Oxygenation (ECMO)',
      category: 'Critical Care',
      isProvided: id === 'H2' || id === 'H5' || id === 'H6',
    },
    {
      id: `${id}-treat-8`,
      name: 'Pediatric Intensive Care Unit (PICU)',
      category: 'Pediatrics',
      isProvided: id === 'H1' || id === 'H2' || id === 'H4' || id === 'H5',
    },
    {
      id: `${id}-treat-9`,
      name: 'Toxicology & Snakebite Antivenom Unit',
      category: 'Emergency',
      isProvided: id === 'H4' || id === 'H5' || id === 'H3',
    },
    {
      id: `${id}-treat-10`,
      name: 'Emergency Blood Bank (O-Negative Rapid Release)',
      category: 'Emergency',
      isProvided: true,
    },
    {
      id: `${id}-treat-11`,
      name: 'Orthopedic Fracture Closed/Open Fixation',
      category: 'Trauma & Burns',
      isProvided: true,
    },
    {
      id: `${id}-treat-12`,
      name: 'Hyperbaric Oxygen Therapy (HBOT)',
      category: 'Specialized',
      isProvided: id === 'H5',
    },
  ];
}
