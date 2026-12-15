import { ArrowLeft, Building2, CheckCircle2, ChevronRight, Clock, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { formatRemainingEta } from '../data/mumbaiGeo';
import type { BedField, Hospital, TriageResult } from '../types/triage';

interface HospitalERPortalProps {
  hospitals: Hospital[];
  briefs: TriageResult[];
  activeTriageId: string;
  simProgress: number;
  prefersReducedMotion: boolean;
  onAdjustBed: (hospitalId: string, field: BedField, delta: number) => void;
}

const BED_ROWS: { field: BedField; label: string; shortLabel: string }[] = [
  { field: 'ICU_Beds', label: 'ICU Beds', shortLabel: 'ICU' },
  { field: 'Burn_Beds', label: 'Burn Beds', shortLabel: 'Burn' },
  { field: 'General_Beds', label: 'General Beds', shortLabel: 'Gen' },
];

function getSeverityBadgeClass(severity: TriageResult['severity']): string {
  if (severity === 'CRITICAL') {
    return 'bg-critical-container text-on-critical-container border-critical';
  }
  if (severity === 'URGENT') {
    return 'bg-urgent-container text-on-urgent-container border-urgent';
  }
  if (severity === 'INVALID') {
    return 'bg-surface-container-low text-on-surface border-outline';
  }
  return 'bg-stable-container text-on-stable-container border-stable';
}

function HandoverTransitStatus({
  brief,
  isLiveActive,
  simProgress,
  prefersReducedMotion,
}: {
  brief: TriageResult;
  isLiveActive: boolean;
  simProgress: number;
  prefersReducedMotion: boolean;
}) {
  const etaMins = brief.assignedEtaMins ?? brief.assignedHospital?.ETA_From_Powai ?? null;
  const effectiveProgress = isLiveActive
    ? prefersReducedMotion
      ? etaMins !== null
        ? 0.45
        : 0
      : simProgress
    : etaMins !== null
    ? 1
    : 0;
  const pct = Math.round(effectiveProgress * 100);
  const etaText = isLiveActive
    ? formatRemainingEta(etaMins, effectiveProgress)
    : etaMins !== null
    ? 'Arrived'
    : '--';

  if (etaMins === null) return null;

  return (
    <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-2 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <span className="text-on-surface-variant font-semibold">
          {isLiveActive ? 'Simulated Transit' : 'Transit Complete'}
        </span>
        <span className="text-on-surface font-semibold">
          ETA: {etaText} ({pct}%)
        </span>
      </div>
      <div className="w-full h-1.5 bg-surface-container-highest rounded-sm overflow-hidden" aria-hidden="true">
        <div
          className={`h-full ${effectiveProgress >= 0.99 ? 'bg-stable' : 'bg-on-surface'} origin-left`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function HospitalERPortal({
  hospitals,
  briefs,
  activeTriageId,
  simProgress,
  prefersReducedMotion,
  onAdjustBed,
}: HospitalERPortalProps) {
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  const selectedHospital = selectedHospitalId
    ? hospitals.find((h) => h.id === selectedHospitalId) ?? null
    : null;

  const getBriefCountForHospital = (hospitalId: string) =>
    briefs.filter((b) => b.assignedHospital?.id === hospitalId).length;

  if (selectedHospital) {
    const facilityBriefs = briefs.filter((b) => b.assignedHospital?.id === selectedHospital.id);
    const totalBeds =
      selectedHospital.ICU_Beds + selectedHospital.Burn_Beds + selectedHospital.General_Beds;

    return (
      <section
        role="tabpanel"
        id="panel-er-portal"
        aria-labelledby="tab-er-portal"
        tabIndex={0}
        className="flex flex-col gap-4"
      >
        {/* Top Breadcrumb + Facility Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedHospitalId(null)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="font-label text-[12px] leading-[16px] font-semibold">All Hospitals</span>
            </button>
            <div className="flex items-center gap-1.5 text-[12px] text-on-surface-variant">
              <span>Hospital ER Portal</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-on-surface">{selectedHospital.name}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1" aria-label="Switch hospital station">
            {hospitals.map((h) => {
              const isCurrent = h.id === selectedHospital.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHospitalId(h.id)}
                  className={`px-2 py-1 rounded-sm font-mono text-[11px] leading-[14px] font-semibold border tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer ${
                    isCurrent
                      ? 'bg-primary-container text-on-primary-container border-primary-container'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant hover:text-on-surface'
                  }`}
                >
                  {h.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* Facility Header Card */}
        <div className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] leading-[15px] font-semibold px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface-variant tabular-nums">
                {selectedHospital.id}
              </span>
              <h2 className="font-headline text-[22px] leading-[26px] font-bold text-on-surface">
                {selectedHospital.name}
              </h2>
            </div>
            <p className="font-mono text-[12px] leading-[16px] text-on-surface-variant tabular-nums">
              District: {selectedHospital.area} · ETA from Powai: {selectedHospital.ETA_From_Powai} min · Total Available Beds: {totalBeds}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {selectedHospital.Has_Cath_Lab && (
              <span className="font-mono text-[11px] leading-[14px] font-semibold px-2 py-1 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant">
                24x7 Cath Lab
              </span>
            )}
            {selectedHospital.Has_Neuro_ICU && (
              <span className="font-mono text-[11px] leading-[14px] font-semibold px-2 py-1 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant">
                Neuro ICU
              </span>
            )}
            {!selectedHospital.Has_Cath_Lab && !selectedHospital.Has_Neuro_ICU && (
              <span className="font-mono text-[11px] leading-[14px] font-semibold px-2 py-1 rounded-sm bg-surface-container-low text-on-surface-variant border border-outline-variant">
                Standard ER
              </span>
            )}
          </div>
        </div>

        {/* Dedicated Bed Capacity Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {BED_ROWS.map((row) => {
            const val = selectedHospital[row.field];
            const isZero = val === 0;
            return (
              <div
                key={row.field}
                className="bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
                    {row.label}
                  </span>
                  <span
                    className={`font-mono text-[11px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm border ${
                      isZero
                        ? 'bg-critical-container text-on-critical-container border-critical'
                        : 'bg-stable-container text-on-stable-container border-stable'
                    }`}
                  >
                    {isZero ? 'EXHAUSTED' : 'AVAILABLE'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`font-mono text-[28px] leading-[32px] font-bold tabular-nums ${
                      isZero ? 'text-critical' : 'text-on-surface'
                    }`}
                  >
                    {val}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isZero}
                      onClick={() => onAdjustBed(selectedHospital.id, row.field, -1)}
                      aria-label={`Decrease ${row.label} at ${selectedHospital.name}`}
                      className={`w-9 h-9 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
                        isZero
                          ? 'opacity-40 cursor-not-allowed'
                          : 'hover:bg-surface-container-highest cursor-pointer'
                      }`}
                    >
                      <Minus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustBed(selectedHospital.id, row.field, 1)}
                      aria-label={`Increase ${row.label} at ${selectedHospital.name}`}
                      className="w-9 h-9 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant hover:bg-surface-container-highest inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Facility-Specific Pre-Arrival Handovers */}
        <section aria-labelledby="heading-facility-briefs" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2">
            <h3
              id="heading-facility-briefs"
              className="font-headline text-[18px] leading-[22px] font-bold text-on-surface"
            >
              Incoming Pre-Arrival Handovers — {selectedHospital.name}
            </h3>
            <span className="font-mono text-[12px] leading-[16px] font-medium text-on-surface-variant tabular-nums">
              {facilityBriefs.length} Assigned
            </span>
          </div>

          {facilityBriefs.length === 0 ? (
            <div className="bg-surface-container border border-outline-variant rounded-md p-4 text-[13px] leading-[19px] text-on-surface-variant">
              No incoming pre-arrival handovers currently routed to {selectedHospital.name}. Total active network handovers: {briefs.length}.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {facilityBriefs.map((b) => (
                <article
                  key={b.id}
                  className="bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2"
                >
                  <header className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] leading-[16px] font-semibold text-on-surface tabular-nums">
                      {b.ambulanceId} ({b.ambulanceTier}) · ETA {b.assignedEtaMins ?? selectedHospital.ETA_From_Powai} min
                    </span>
                    <span
                      className={`font-label text-[11px] leading-[14px] font-semibold px-2 py-0.5 rounded-sm border shrink-0 ${getSeverityBadgeClass(
                        b.severity
                      )}`}
                    >
                      {b.severity}
                    </span>
                  </header>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-[11px] leading-[15px] text-on-surface-variant tabular-nums">
                      Dispatched: {b.timestamp} · {b.bedNote}
                    </p>
                    {b.erPrepSentAt ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] leading-[14px] font-semibold px-2 py-0.5 rounded-sm bg-stable-container text-on-stable-container border border-stable tabular-nums">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                        ER Prep Overview Received · {b.erPrepSentAt}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] leading-[14px] font-medium px-2 py-0.5 rounded-sm bg-surface-container-low text-on-surface-variant border border-outline-variant">
                        <Clock className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                        Awaiting ER Prep Send
                      </span>
                    )}
                  </div>
                  <HandoverTransitStatus
                    brief={b}
                    isLiveActive={b.id === activeTriageId}
                    simProgress={simProgress}
                    prefersReducedMotion={prefersReducedMotion}
                  />
                  {b.conditionCategory && (
                    <span className="self-start font-mono text-[11px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant">
                      {b.conditionCategory}
                    </span>
                  )}
                  <p className="font-body text-[13px] leading-[19px] text-on-surface">{b.patientSummary}</p>
                  {b.requiredPrep.length > 0 && (
                    <div className="flex flex-col gap-1 bg-surface-container-low border border-outline-variant rounded-sm p-2">
                      <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
                        Required ER Preparation
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {b.requiredPrep.map((prep) => (
                          <span
                            key={prep}
                            className="font-mono text-[11px] leading-[14px] font-medium px-2 py-0.5 rounded-sm bg-surface-container text-on-surface border border-outline-variant"
                          >
                            {prep}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="font-mono text-[11px] leading-[16px] text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm p-2">
                    &ldquo;{b.rawTranscript}&rdquo;
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    );
  }

  return (
    <section
      role="tabpanel"
      id="panel-er-portal"
      aria-labelledby="tab-er-portal"
      tabIndex={0}
      className="flex flex-col gap-5"
    >
      {/* Portal Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
        <div>
          <h2 className="font-headline text-[20px] leading-[26px] font-bold tracking-tight text-on-surface">
            Mumbai Hospital ER Network — Live Availability
          </h2>
          <p className="font-body text-[12px] leading-[17px] text-on-surface-variant">
            Select any facility to open its dedicated ER station, or adjust ward bed capacity directly.
          </p>
        </div>
        <span className="font-mono text-[11px] leading-[15px] font-semibold text-on-surface bg-surface-container border border-outline-variant px-2.5 py-1 rounded-sm tabular-nums">
          {hospitals.length} Facilities Active
        </span>
      </div>

      {/* Desktop High-Density Hospital Availability Table */}
      <div className="hidden md:block bg-surface-container border border-outline-variant rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container-low text-[11px] leading-[14px] font-label font-semibold text-on-surface-variant">
              <th className="py-2.5 px-3">Facility</th>
              <th className="py-2.5 px-3">Area</th>
              <th className="py-2.5 px-3 text-right">ETA</th>
              <th className="py-2.5 px-3">Capabilities</th>
              <th className="py-2.5 px-3 text-center">ICU Beds</th>
              <th className="py-2.5 px-3 text-center">Burn Beds</th>
              <th className="py-2.5 px-3 text-center">General Beds</th>
              <th className="py-2.5 px-3 text-right">Total</th>
              <th className="py-2.5 px-3 text-right">Briefs</th>
              <th className="py-2.5 px-3 text-right">ER Station</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant text-[13px] leading-[18px]">
            {hospitals.map((h) => {
              const totalBeds = h.ICU_Beds + h.Burn_Beds + h.General_Beds;
              const incomingCount = getBriefCountForHospital(h.id);

              return (
                <tr key={h.id} className="hover:bg-surface-container-low">
                  <td className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => setSelectedHospitalId(h.id)}
                      className="text-left font-title font-semibold text-on-surface hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
                    >
                      <span className="font-mono text-[11px] text-on-surface-variant mr-1.5 tabular-nums">
                        {h.id}
                      </span>
                      {h.name}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-on-surface-variant">{h.area}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[12px] text-on-surface tabular-nums">
                    {h.ETA_From_Powai} min
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1">
                      {h.Has_Cath_Lab && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface">
                          Cath Lab
                        </span>
                      )}
                      {h.Has_Neuro_ICU && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface">
                          Neuro ICU
                        </span>
                      )}
                    </div>
                  </td>

                  {BED_ROWS.map((row) => {
                    const val = h[row.field];
                    const isZero = val === 0;
                    return (
                      <td key={row.field} className="py-2 px-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={isZero}
                            onClick={() => onAdjustBed(h.id, row.field, -1)}
                            aria-label={`Decrease ${row.label} at ${h.name}`}
                            className={`w-6 h-6 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
                              isZero
                                ? 'opacity-40 cursor-not-allowed'
                                : 'hover:bg-surface-container-highest cursor-pointer'
                            }`}
                          >
                            <Minus className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <span
                            className={`font-mono text-[12px] font-semibold w-5 text-center tabular-nums ${
                              isZero ? 'text-critical' : 'text-stable'
                            }`}
                          >
                            {val}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAdjustBed(h.id, row.field, 1)}
                            aria-label={`Increase ${row.label} at ${h.name}`}
                            className="w-6 h-6 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant hover:bg-surface-container-highest inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
                          >
                            <Plus className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    );
                  })}

                  <td className="py-2.5 px-3 text-right font-mono text-[12px] font-semibold text-on-surface tabular-nums">
                    {totalBeds}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-[12px] tabular-nums">
                    <span className={incomingCount > 0 ? 'font-semibold text-on-surface' : 'text-on-surface-variant'}>
                      {incomingCount}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedHospitalId(h.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-primary-container text-on-primary-container hover:opacity-90 font-label text-[11px] font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
                    >
                      <span>Open ER</span>
                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Hospital Availability Cards */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {hospitals.map((h) => {
          const totalBeds = h.ICU_Beds + h.Burn_Beds + h.General_Beds;
          const incomingCount = getBriefCountForHospital(h.id);
          return (
            <article
              key={h.id}
              className="bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2.5"
            >
              <header className="flex items-start justify-between gap-2 border-b border-outline-variant pb-2">
                <div>
                  <h3 className="font-title text-[15px] leading-[20px] font-semibold text-on-surface">
                    {h.name}
                  </h3>
                  <p className="font-mono text-[11px] leading-[15px] text-on-surface-variant tabular-nums">
                    {h.id} · {h.area} · ETA {h.ETA_From_Powai} min · Total {totalBeds}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHospitalId(h.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm bg-primary-container text-on-primary-container font-label text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  <span>ER Page</span>
                  <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </header>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap gap-1">
                  {h.Has_Cath_Lab && (
                    <span className="font-mono px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface">
                      Cath Lab
                    </span>
                  )}
                  {h.Has_Neuro_ICU && (
                    <span className="font-mono px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface">
                      Neuro ICU
                    </span>
                  )}
                </div>
                <span className="font-mono text-on-surface-variant tabular-nums">
                  {incomingCount} incoming
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                {BED_ROWS.map((row) => {
                  const val = h[row.field];
                  const isZero = val === 0;
                  return (
                    <div
                      key={row.field}
                      className="flex items-center justify-between gap-2 bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5"
                    >
                      <span className="font-body text-[12px] leading-[16px] text-on-surface-variant">
                        {row.label}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isZero}
                          onClick={() => onAdjustBed(h.id, row.field, -1)}
                          aria-label={`Decrease ${row.label} at ${h.name}`}
                          className={`w-8 h-8 rounded-sm bg-surface-container text-on-surface border border-outline-variant inline-flex items-center justify-center ${
                            isZero ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <span
                          className={`font-mono text-[13px] font-semibold w-6 text-center tabular-nums ${
                            isZero ? 'text-critical' : 'text-stable'
                          }`}
                        >
                          {val}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustBed(h.id, row.field, 1)}
                          aria-label={`Increase ${row.label} at ${h.name}`}
                          className="w-8 h-8 rounded-sm bg-surface-container text-on-surface border border-outline-variant inline-flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>

      {/* Incoming Pre-Arrival Trauma Handover Cards */}
      <section aria-labelledby="heading-er-briefs" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-on-surface-variant" strokeWidth={1.75} aria-hidden="true" />
            <h3 id="heading-er-briefs" className="font-headline text-[18px] leading-[22px] font-bold text-on-surface">
              Incoming Pre-Arrival Trauma Handover Cards
            </h3>
          </div>
          <span className="font-mono text-[12px] leading-[16px] font-medium text-on-surface-variant tabular-nums">
            {briefs.length} {briefs.length === 1 ? 'Active Brief' : 'Active Briefs'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {briefs.map((b) => {
            const assigned = b.assignedHospital;
            const eta = b.assignedEtaMins ?? assigned?.ETA_From_Powai;
            const hospLabel = assigned
              ? `${assigned.name} (ETA ${eta} min)`
              : 'Escalated to Command';

            return (
              <article
                key={b.id}
                className="bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2"
              >
                <header className="flex items-center justify-between gap-2">
                  {assigned ? (
                    <button
                      type="button"
                      onClick={() => setSelectedHospitalId(assigned.id)}
                      className="font-title text-[15px] leading-[20px] font-semibold text-on-surface hover:underline text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer tabular-nums"
                    >
                      {hospLabel}
                    </button>
                  ) : (
                    <span className="font-title text-[15px] leading-[20px] font-semibold text-on-surface">
                      {hospLabel}
                    </span>
                  )}
                  <span
                    className={`font-label text-[11px] leading-[14px] font-semibold px-2 py-0.5 rounded-sm border shrink-0 ${getSeverityBadgeClass(
                      b.severity
                    )}`}
                  >
                    {b.severity}
                  </span>
                </header>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] leading-[15px] font-medium text-on-surface-variant tabular-nums">
                    {b.timestamp} · {b.ambulanceId} ({b.ambulanceTier})
                  </p>
                  {b.erPrepSentAt ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] leading-[14px] font-semibold px-2 py-0.5 rounded-sm bg-stable-container text-on-stable-container border border-stable tabular-nums">
                      <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      ER Prep Overview Received · {b.erPrepSentAt}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] leading-[14px] font-medium px-2 py-0.5 rounded-sm bg-surface-container-low text-on-surface-variant border border-outline-variant">
                      <Clock className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      Awaiting ER Prep Send
                    </span>
                  )}
                </div>
                <HandoverTransitStatus
                  brief={b}
                  isLiveActive={b.id === activeTriageId}
                  simProgress={simProgress}
                  prefersReducedMotion={prefersReducedMotion}
                />
                {b.conditionCategory && (
                  <span className="self-start font-mono text-[11px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant">
                    {b.conditionCategory}
                  </span>
                )}
                <p className="font-body text-[13px] leading-[19px] text-on-surface">{b.patientSummary}</p>
                {b.requiredPrep && b.requiredPrep.length > 0 && (
                  <div className="flex flex-col gap-1 bg-surface-container-low border border-outline-variant rounded-sm p-2">
                    <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
                      Required ER Preparation
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {b.requiredPrep.map((prep) => (
                        <span
                          key={prep}
                          className="font-mono text-[11px] leading-[14px] font-medium px-2 py-0.5 rounded-sm bg-surface-container text-on-surface border border-outline-variant"
                        >
                          {prep}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <p className="font-mono text-[11px] leading-[16px] font-medium text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm p-2">
                  &ldquo;{b.rawTranscript}&rdquo;
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
