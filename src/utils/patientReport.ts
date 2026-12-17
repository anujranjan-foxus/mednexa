import { jsPDF } from 'jspdf';
import type { TriageResult } from '../types/triage';
import { stripHumanNamesFromTranscript } from './privacySanitizer';

const DIRECTIVE_PHRASE_PATTERN =
  /\b(requires?|mandates?|indicated|protocol|allocation|allocated|prophylaxis|administer|initiate|intubation|resuscitation|imaging|evaluation|stratification|high pretest probability|risk factor)\b/i;

function extractSymptomOnlyStatement(summary: string): string {
  const sanitized = stripHumanNamesFromTranscript(summary);
  if (!sanitized) return '';

  // Remove diagnostic/recommendation clauses after semicolons or em-dashes
  const beforeSemi = sanitized.split(';')[0] ?? sanitized;
  const beforeDash = beforeSemi.split(/\s+—\s+/)[0] ?? beforeSemi;
  const clean = beforeDash.trim().replace(/[.;,\s]+$/, '');
  return clean ? `${clean}.` : '';
}

function collectObservedSymptoms(triage: TriageResult): string[] {
  const items: string[] = [];
  const seen = new Set<string>();

  const pushClean = (raw: string) => {
    const clean = stripHumanNamesFromTranscript(raw).trim();
    if (!clean) return;
    if (DIRECTIVE_PHRASE_PATTERN.test(clean)) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(clean);
    }
  };

  for (const flag of triage.redFlags) {
    pushClean(flag);
  }

  if (items.length === 0) {
    const fallbackSymptom = extractSymptomOnlyStatement(triage.patientSummary);
    if (fallbackSymptom) {
      items.push(fallbackSymptom);
    }
  }

  return items;
}

/**
 * Generates a clean plain-text structure of the Patient Overview Report
 * containing strictly reported symptoms, privacy-filtered caller statements,
 * and dispatch metadata (excluding clinical directives or advice).
 */
export function buildCleanPatientOverviewReport(triage: TriageResult): string {
  const symptoms = collectObservedSymptoms(triage);
  const symptomNarrative = extractSymptomOnlyStatement(triage.patientSummary);
  const safeTranscript = stripHumanNamesFromTranscript(triage.rawTranscript);
  const eta = triage.assignedEtaMins ?? triage.assignedHospital?.ETA_From_Powai ?? null;

  const lines: string[] = [
    'PATIENT OVERVIEW REPORT',
    `Date / Time       : ${new Date().toLocaleDateString('en-IN')} | ${triage.timestamp}`,
    `Case Reference    : ${triage.id}`,
    `Acuity Priority   : ${triage.severity}`,
    `Incident Origin   : ${triage.incidentOrigin?.label ?? 'Powai, Mumbai'}`,
    `Transport Unit    : ${triage.ambulanceId} (${triage.ambulanceTier})`,
    `Receiving Center  : ${
      triage.assignedHospital
        ? `${triage.assignedHospital.name}, ${triage.assignedHospital.area}${
            eta !== null ? ` (ETA ${eta} min)` : ''
          }`
        : 'Pending Assignment'
    }`,
    '',
    'REPORTED SYMPTOMS',
    ...(symptomNarrative ? [symptomNarrative] : []),
    ...(symptoms.length > 0 ? symptoms.map((s) => `- ${s}`) : ['- Acute symptoms reported at intake.']),
    ...(safeTranscript
      ? ['', 'CALLER SYMPTOM TRANSCRIPT (NAMES REMOVED)', `"${safeTranscript}"`]
      : []),
    '',
    'Factual symptom overview only. No clinical advice or directives.',
  ];

  return lines.join('\n');
}

export function buildCleanPatientOverviewPdf(triage: TriageResult): jsPDF {
  const symptoms = collectObservedSymptoms(triage);
  const symptomNarrative = extractSymptomOnlyStatement(triage.patientSummary);
  const safeTranscript = stripHumanNamesFromTranscript(triage.rawTranscript);
  const eta = triage.assignedEtaMins ?? triage.assignedHospital?.ETA_From_Powai ?? null;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 20) {
      doc.addPage();
      y = 18;
    }
  };

  // Top Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('PATIENT OVERVIEW REPORT', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Symptom Summary & Pre-Arrival Dispatch Record', margin, y + 5.5);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y + 8.5, pageWidth - margin, y + 8.5);
  y += 15;

  // Metadata Table Box
  const receivingLabel = triage.assignedHospital
    ? `${triage.assignedHospital.name}, ${triage.assignedHospital.area}${
        eta !== null ? ` (ETA ${eta} min)` : ''
      }`
    : 'Pending Assignment';

  const metaRows: [string, string][] = [
    ['Date / Time', `${new Date().toLocaleDateString('en-IN')} · ${triage.timestamp}`],
    ['Case Reference', triage.id],
    ['Acuity Priority', triage.severity],
    ['Incident Origin', triage.incidentOrigin?.label ?? 'Powai, Mumbai'],
    ['Transport Unit', `${triage.ambulanceId} (${triage.ambulanceTier})`],
    ['Receiving Center', receivingLabel],
  ];

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  const metaBoxHeight = metaRows.length * 7 + 5;
  doc.rect(margin, y, contentWidth, metaBoxHeight, 'FD');

  let metaY = y + 6;
  for (const [label, value] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(label.toUpperCase(), margin + 4, metaY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const wrappedVal = doc.splitTextToSize(value, contentWidth - 48);
    doc.text(wrappedVal[0] ?? value, margin + 44, metaY);
    metaY += 7;
  }

  y += metaBoxHeight + 10;

  // Reported Symptoms Section
  ensureSpace(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('REPORTED SYMPTOMS', margin, y);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  y += 8;

  if (symptomNarrative) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    const narrativeLines = doc.splitTextToSize(symptomNarrative, contentWidth) as string[];
    ensureSpace(narrativeLines.length * 5.2 + 4);
    doc.text(narrativeLines, margin, y);
    y += narrativeLines.length * 5.2 + 4;
  }

  const symptomBullets =
    symptoms.length > 0 ? symptoms : ['Acute clinical symptoms reported at intake.'];
  for (const s of symptomBullets) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(s, contentWidth - 7) as string[];
    ensureSpace(wrapped.length * 5.2 + 2);
    doc.text('-', margin + 1.5, y);
    doc.text(wrapped, margin + 6, y);
    y += wrapped.length * 5.2 + 1.8;
  }

  // Caller Symptom Transcript Section
  if (safeTranscript) {
    y += 6;
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('CALLER SYMPTOM STATEMENT (NAMES REMOVED)', margin, y);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(margin, y + 2, pageWidth - margin, y + 2);
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const quoteLines = doc.splitTextToSize(`"${safeTranscript}"`, contentWidth - 8) as string[];
    const boxHeight = quoteLines.length * 4.8 + 7;
    ensureSpace(boxHeight + 4);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentWidth, boxHeight, 'FD');
    doc.text(quoteLines, margin + 4, y + 5.5);
    y += boxHeight + 6;
  }

  // Bottom Disclaimer Footer
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Factual symptom overview only. Contains no physician recommendations or clinical directives.',
    margin,
    pageHeight - 11
  );

  return doc;
}

export function downloadPatientOverviewReport(triage: TriageResult): void {
  const doc = buildCleanPatientOverviewPdf(triage);
  const safeId = triage.id.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`patient-overview-${safeId || 'report'}.pdf`);
}
