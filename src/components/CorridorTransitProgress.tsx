import { ArrowRight, CheckCircle2, MapPin, Navigation, Pause, Play, RotateCcw, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  ARTERIAL_ROADS,
  buildSimulatedRoute,
  detectOriginFromTranscript,
  formatRemainingEta,
  HOSPITAL_NODES,
  interpolatePointOnWaypoints,
  LANDMARK_NODES,
  MAP_HEIGHT,
  MAP_WIDTH,
  MUMBAI_PENINSULA_PATH,
  NAVI_MUMBAI_PATH,
  POWAI_LAKE_PATH,
  type TrafficLevel,
  VIHAR_LAKE_PATH,
} from '../data/mumbaiGeo';
import type { Hospital, TriageResult } from '../types/triage';

interface CorridorTransitProgressProps {
  activeTriage: TriageResult | null;
  hospitals: Hospital[];
  simProgress: number;
  simPlaying: boolean;
  prefersReducedMotion: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
}

function getTrafficStroke(level: TrafficLevel): string {
  if (level === 'heavy') return 'var(--critical)';
  if (level === 'moderate') return 'var(--urgent)';
  return 'var(--stable)';
}

export function CorridorTransitProgress({
  activeTriage,
  hospitals,
  simProgress,
  simPlaying,
  prefersReducedMotion,
  onTogglePlay,
  onReplay,
}: CorridorTransitProgressProps) {
  const [hoveredRoadId, setHoveredRoadId] = useState<string | null>(null);

  const fallbackOrigin = detectOriginFromTranscript(activeTriage?.rawTranscript ?? '');
  const origin = activeTriage?.incidentOrigin
    ? {
        id: activeTriage.incidentOrigin.id,
        label: activeTriage.incidentOrigin.label,
        shortLabel: activeTriage.incidentOrigin.shortLabel,
        point: { x: activeTriage.incidentOrigin.x, y: activeTriage.incidentOrigin.y },
        labelOffset: activeTriage.incidentOrigin.labelOffset,
      }
    : fallbackOrigin;

  const assigned = activeTriage?.assignedHospital ?? null;
  const assignedId = assigned?.id ?? null;
  const etaMap = activeTriage?.etaByHospitalId ?? null;

  const getEta = (h: Hospital): number => etaMap?.[h.id] ?? h.ETA_From_Powai;
  const assignedEta = activeTriage?.assignedEtaMins ?? (assigned ? getEta(assigned) : null);

  const bypassedMap = new Map(
    (activeTriage?.bypassedHospitals ?? []).map((b) => [b.hospitalId, b])
  );

  const { waypoints, segments, trafficNote } = buildSimulatedRoute(
    origin,
    assignedId,
    assignedEta,
    assigned?.name
  );

  const effectiveProgress = prefersReducedMotion ? (assignedId ? 0.45 : 0) : simProgress;
  const pct = assignedId ? Math.round(effectiveProgress * 100) : 0;
  const remainingEtaText = formatRemainingEta(assignedEta, effectiveProgress);

  const { point: ambulancePos } = interpolatePointOnWaypoints(waypoints, effectiveProgress);

  // Rank hospitals dynamically from NEAREST to FARTHEST relative to incident origin
  const sortedHospitals = [...hospitals].sort((a, b) => getEta(a) - getEta(b));

  const checkpoints = sortedHospitals.filter((h) => {
    if (h.id === assignedId) return true;
    if (bypassedMap.has(h.id)) return true;
    return false;
  });

  const maxEta = assignedEta ?? (checkpoints[checkpoints.length - 1] ? getEta(checkpoints[checkpoints.length - 1]) : 30);
  const hoveredRoad = hoveredRoadId ? ARTERIAL_ROADS.find((r) => r.id === hoveredRoadId) ?? null : null;

  return (
    <section
      role="tabpanel"
      id="panel-corridor"
      aria-labelledby="tab-corridor"
      tabIndex={0}
      className="flex-1 flex flex-col gap-3"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
        <div className="flex items-center gap-2">
          <Navigation className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h2 className="font-headline text-[20px] leading-[24px] font-bold tracking-tight text-on-surface">
              Live Corridor Transit Progress
            </h2>
            <p className="font-mono text-[11px] leading-[15px] text-on-surface-variant">
              Origin-Aware Near-to-Far Routing &amp; Simulated Mumbai Telemetry (Demo Mode)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!prefersReducedMotion && assignedId && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={simPlaying ? 'Pause ambulance simulation' : 'Play ambulance simulation'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
            >
              {simPlaying ? (
                <Pause className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{simPlaying ? 'Pause' : 'Play'}</span>
            </button>
          )}

          {assignedId && (
            <button
              type="button"
              onClick={onReplay}
              aria-label="Replay ambulance transit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Replay</span>
            </button>
          )}
        </div>
      </div>

      {/* Caregiver Hospital Preference Override (Null by default) */}
      <div className="bg-surface-container border border-outline-variant rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
            Caregiver Hospital Preference Override:
          </span>
          <span className="font-mono text-[12px] leading-[16px] text-on-surface-variant italic">
            None (Default Auto-Routing Active)
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-outline px-2 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant">
            Override Target: null
          </span>
        </div>
      </div>

      {/* Telemetry Overview + Progress Track */}
      <div className="bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2.5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
            <span className="font-label text-[11px] leading-[14px] text-on-surface-variant block">Unit ID</span>
            <span className="font-mono text-[13px] leading-[18px] font-semibold text-on-surface tabular-nums">
              {activeTriage?.ambulanceId ?? '--'}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
            <span className="font-label text-[11px] leading-[14px] text-on-surface-variant block">Unit Tier</span>
            <span className="font-mono text-[13px] leading-[18px] font-semibold text-on-surface tabular-nums">
              {activeTriage?.ambulanceTier ?? '--'}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
            <span className="font-label text-[11px] leading-[14px] text-on-surface-variant block">Simulated ETA</span>
            <span className="font-mono text-[13px] leading-[18px] font-semibold text-on-surface tabular-nums">
              {remainingEtaText}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
            <span className="font-label text-[11px] leading-[14px] text-on-surface-variant block">Transit Progress</span>
            <span className="font-mono text-[13px] leading-[18px] font-semibold text-on-surface tabular-nums">
              {assignedId ? `${pct}%` : '--'}
            </span>
          </div>
        </div>

        {/* Departure -> Arrival Status Line */}
        <div className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2 text-[13px] leading-[18px]">
            <span className="font-semibold text-on-surface-variant">Departing From:</span>
            <span className="font-semibold text-on-surface">
              {assignedId ? origin.label : 'No Active Origin'}
            </span>
            <ArrowRight className="w-4 h-4 text-outline shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-semibold text-on-surface-variant">Arriving At:</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {assigned
                ? `${assigned.name}, ${assigned.area} — ${assignedEta ?? assigned.ETA_From_Powai} min ETA`
                : activeTriage?.severity === 'INVALID'
                ? 'No Action Taken (Unrelated / Non-Important Call)'
                : activeTriage
                ? 'Escalated — No Compatible Facility'
                : 'Awaiting Live AI Triage'}
            </span>
          </div>
          <p className="font-body text-[12px] leading-[17px] text-on-surface-variant">{trafficNote}</p>
        </div>

        {/* Animated Progress Track */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-variant tabular-nums">
            <span>0% · {assignedId ? origin.shortLabel : 'Standby'}</span>
            <span>
              {assignedId
                ? `${pct}% · ${effectiveProgress >= 0.99 ? 'Arrived at ER Bay' : 'En Route'}`
                : 'No Active Route'}
            </span>
            <span>100% · {assigned ? assigned.name.replace(' Hospital', '') : 'Target'}</span>
          </div>

          <div className="relative pt-3.5 pb-1.5">
            <div
              className="w-full h-2.5 bg-surface-container-highest border border-outline-variant rounded-sm overflow-hidden"
              role="progressbar"
              aria-label="Ambulance corridor transit progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div
                className={`h-full ${effectiveProgress >= 0.99 ? 'bg-stable' : 'bg-primary-container'}`}
                style={{ width: `${pct}%` }}
              />
            </div>

            {checkpoints.map((h) => {
              const isAssigned = h.id === assignedId;
              const hEta = getEta(h);
              const posPct = isAssigned
                ? 100
                : Math.min(92, Math.max(8, Math.round((hEta / Math.max(1, maxEta)) * 100)));
              return (
                <div
                  key={`node-${h.id}`}
                  style={{ left: `${posPct}%`, transform: 'translateX(-50%)' }}
                  className="absolute top-[13px] pointer-events-none"
                  aria-hidden="true"
                >
                  <div
                    className={`w-3 h-3 rounded-sm border ${
                      isAssigned ? 'bg-stable border-on-surface' : 'bg-critical-container border-critical'
                    }`}
                  />
                </div>
              );
            })}

            {assignedId && (
              <div
                style={{
                  left: `${Math.min(95, Math.max(5, pct))}%`,
                  transform: 'translateX(-50%)',
                }}
                className="absolute -top-1 pointer-events-none"
                aria-hidden="true"
              >
                <span className="inline-block px-1.5 py-0 rounded-sm bg-primary-container text-on-primary-container font-mono text-[10px] leading-[14px] font-bold tabular-nums">
                  EMS
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: Accurate Mumbai Corridor Map (Left) + Checkpoints & Network Disposition (Right) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Mumbai Peninsula & Live Ambulance Map */}
        <section
          aria-labelledby="heading-mumbai-map"
          className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2">
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <h3 id="heading-mumbai-map" className="font-title text-[14px] leading-[18px] font-semibold text-on-surface">
                Mumbai Live Corridor Map
              </h3>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] text-on-surface-variant">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-stable inline-block" aria-hidden="true" />
                Clear
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-urgent inline-block" aria-hidden="true" />
                Mod
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-critical inline-block" aria-hidden="true" />
                Heavy
              </span>
            </div>
          </div>

          <div className="relative flex-1 min-h-[280px] md:min-h-[340px] lg:min-h-[380px] bg-surface-container-low border border-outline-variant rounded-sm overflow-hidden flex items-center justify-center">
            {hoveredRoad && (
              <div className="absolute top-2 left-2 z-10 bg-surface-container border border-outline-variant rounded-sm px-2 py-1 font-mono text-[11px] leading-[15px] text-on-surface pointer-events-none">
                <span className="font-semibold block">{hoveredRoad.name}</span>
                <span className="text-on-surface-variant">{hoveredRoad.status}</span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              role="img"
              aria-label="Simulated Mumbai peninsula map showing active ambulance transit route and hospital locations"
              className="w-full h-full max-h-[540px]"
            >
              <rect
                x={0}
                y={0}
                width={MAP_WIDTH}
                height={MAP_HEIGHT}
                fill="var(--surface-container-low)"
              />

              <g stroke="var(--outline-variant)" strokeWidth={0.6} strokeDasharray="3 4" opacity={0.6}>
                <line x1={0} y1={170} x2={MAP_WIDTH} y2={170} />
                <line x1={0} y1={340} x2={MAP_WIDTH} y2={340} />
                <line x1={0} y1={510} x2={MAP_WIDTH} y2={510} />
                <line x1={140} y1={0} x2={140} y2={MAP_HEIGHT} />
                <line x1={280} y1={0} x2={280} y2={MAP_HEIGHT} />
              </g>

              <text
                x={58}
                y={335}
                fill="var(--outline)"
                fontSize={10}
                fontFamily="var(--font-mono)"
                letterSpacing="0.14em"
                opacity={0.75}
                transform="rotate(-90 58 335)"
                textAnchor="middle"
              >
                ARABIAN SEA
              </text>
              <text
                x={312}
                y={290}
                fill="var(--outline)"
                fontSize={9}
                fontFamily="var(--font-mono)"
                letterSpacing="0.1em"
                opacity={0.75}
                transform="rotate(-90 312 290)"
                textAnchor="middle"
              >
                THANE CREEK
              </text>

              <path
                d={NAVI_MUMBAI_PATH}
                fill="var(--surface-container)"
                stroke="var(--outline-variant)"
                strokeWidth={1}
                opacity={0.65}
              />

              <path
                d={MUMBAI_PENINSULA_PATH}
                fill="var(--surface-container)"
                stroke="var(--outline)"
                strokeWidth={1.5}
                strokeLinejoin="round"
              />

              <path
                d={VIHAR_LAKE_PATH}
                fill="var(--surface-container-low)"
                stroke="var(--outline-variant)"
                strokeWidth={1}
              />
              <path
                d={POWAI_LAKE_PATH}
                fill="var(--surface-container-low)"
                stroke="var(--outline-variant)"
                strokeWidth={1}
              />

              <g>
                {ARTERIAL_ROADS.map((road) => (
                  <path
                    key={road.id}
                    d={road.d}
                    fill="none"
                    stroke={hoveredRoadId === road.id ? 'var(--on-surface)' : 'var(--outline-variant)'}
                    strokeWidth={hoveredRoadId === road.id ? 2.4 : road.kind === 'arterial' ? 1.8 : 1.2}
                    strokeDasharray={road.kind === 'coastal' ? '4 3' : undefined}
                    onMouseEnter={() => setHoveredRoadId(road.id)}
                    onMouseLeave={() => setHoveredRoadId(null)}
                    className="cursor-pointer"
                  />
                ))}
              </g>

              {LANDMARK_NODES.map((lm) => (
                <g key={lm.label} pointerEvents="none">
                  <circle cx={lm.x} cy={lm.y} r={2} fill="var(--outline)" />
                  <text
                    x={lm.lx}
                    y={lm.ly}
                    textAnchor={lm.anchor}
                    fill="var(--on-surface-variant)"
                    fontSize={9}
                    fontFamily="var(--font-mono)"
                  >
                    {lm.label}
                  </text>
                </g>
              ))}

              {assignedId &&
                segments.map((seg, idx) => (
                  <path
                    key={`seg-${idx}`}
                    d={seg.d}
                    fill="none"
                    stroke={getTrafficStroke(seg.traffic)}
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}

              {assignedId && (
                <g>
                  <circle
                    cx={origin.point.x}
                    cy={origin.point.y}
                    r={6.5}
                    fill="var(--surface-container)"
                    stroke="var(--on-surface)"
                    strokeWidth={2}
                  />
                  <circle cx={origin.point.x} cy={origin.point.y} r={2.5} fill="var(--on-surface)" />
                  <text
                    x={origin.point.x + origin.labelOffset.dx}
                    y={origin.point.y + origin.labelOffset.dy}
                    textAnchor={origin.labelOffset.anchor}
                    fill="var(--on-surface)"
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                  >
                    {origin.shortLabel.toUpperCase()}
                  </text>
                </g>
              )}

              {hospitals.map((h) => {
                const meta = HOSPITAL_NODES[h.id];
                if (!meta) return null;
                const isAssigned = h.id === assignedId;
                const isBypassed = bypassedMap.has(h.id);
                const fill = isAssigned
                  ? 'var(--stable)'
                  : isBypassed
                  ? 'var(--critical)'
                  : 'var(--surface-container-highest)';
                const stroke = isAssigned
                  ? 'var(--on-surface)'
                  : isBypassed
                  ? 'var(--on-critical-container)'
                  : 'var(--outline)';

                return (
                  <g key={`map-hosp-${h.id}`}>
                    <rect
                      x={meta.point.x - (isAssigned ? 5.5 : 4)}
                      y={meta.point.y - (isAssigned ? 5.5 : 4)}
                      width={isAssigned ? 11 : 8}
                      height={isAssigned ? 11 : 8}
                      rx={1.5}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isAssigned ? 2 : 1.25}
                    />
                    <text
                      x={meta.point.x + meta.labelOffset.dx}
                      y={meta.point.y + meta.labelOffset.dy}
                      textAnchor={meta.labelOffset.anchor}
                      fill={
                        isAssigned
                          ? 'var(--stable)'
                          : isBypassed
                          ? 'var(--on-critical-container)'
                          : 'var(--on-surface-variant)'
                      }
                      fontSize={isAssigned ? 10.5 : 9.5}
                      fontWeight={isAssigned ? 700 : 600}
                      fontFamily="var(--font-body)"
                    >
                      {meta.shortName}
                    </text>
                  </g>
                );
              })}

              {assignedId && (
                <g transform={`translate(${ambulancePos.x}, ${ambulancePos.y})`}>
                  {simPlaying && !prefersReducedMotion && effectiveProgress < 0.99 && (
                    <circle
                      cx={0}
                      cy={0}
                      r={14}
                      fill="none"
                      stroke="var(--critical)"
                      strokeWidth={1.5}
                      opacity={0.55}
                    />
                  )}
                  <rect
                    x={-15}
                    y={-10}
                    width={30}
                    height={20}
                    rx={2.5}
                    fill="var(--primary-container)"
                    stroke="var(--critical)"
                    strokeWidth={2}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill="var(--on-primary-container)"
                    fontSize={9.5}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                  >
                    EMS
                  </text>
                </g>
              )}
            </svg>
          </div>

          <div className="flex items-center justify-between gap-2 font-mono text-[11px] leading-[15px] text-on-surface-variant">
            <span>
              {assignedId && activeTriage
                ? `${activeTriage.ambulanceId} · ${pct}% along corridor`
                : 'Ambulance standby — awaiting valid dispatch'}
            </span>
            <span className="tabular-nums">{assigned ? `Target: ${assigned.id}` : 'Standby'}</span>
          </div>
        </section>

        {/* Right Column: Checkpoints + Near-to-Far Network Disposition */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <section className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2">
              <h3 className="font-title text-[14px] leading-[18px] font-semibold text-on-surface">
                Corridor Hospital Checkpoints (Near → Far from {origin.shortLabel})
              </h3>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                {checkpoints.length} checkpoints
              </span>
            </div>

            {checkpoints.length === 0 ? (
              <p className="text-[12px] text-on-surface-variant py-2">
                No active dispatch checkpoints. Run a valid clinical scenario on Call Receiver to inspect corridor routing.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {checkpoints.map((h) => {
                  const isAssigned = h.id === assignedId;
                  const bypassInfo = bypassedMap.get(h.id);
                  const hEta = bypassInfo?.etaMins ?? getEta(h);
                  const isArrived = isAssigned && effectiveProgress >= 0.99;

                  return (
                    <div
                      key={`chk-${h.id}`}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm border text-[12px] leading-[17px] ${
                        isAssigned
                          ? 'bg-surface-container-low border-on-surface'
                          : 'bg-surface-container-lowest border-outline-variant'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isAssigned ? (
                          <CheckCircle2 className="w-4 h-4 text-stable shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <XCircle className="w-4 h-4 text-critical shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span className="font-semibold text-on-surface truncate">{h.name}</span>
                        <span className="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">
                          ({hEta} min)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {bypassInfo && (
                          <span className="font-mono text-[10px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm border bg-critical-container text-on-critical-container border-critical">
                            BYPASSED · {bypassInfo.reason}
                          </span>
                        )}
                        {isAssigned && !isArrived && (
                          <span className="font-mono text-[10px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm border bg-urgent-container text-on-urgent-container border-urgent">
                            EN ROUTE / NEXT
                          </span>
                        )}
                        {isAssigned && (
                          <span className="font-mono text-[10px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm border bg-stable-container text-on-stable-container border-stable">
                            {isArrived ? 'ARRIVED' : 'LOCKED DESTINATION'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-2.5 flex-1">
            <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2">
              <h3 className="font-title text-[14px] leading-[18px] font-semibold text-on-surface">
                Mumbai Hospital Network Disposition (Ranked Near → Far from {origin.shortLabel})
              </h3>
              {prefersReducedMotion && (
                <span className="font-mono text-[10px] text-on-surface-variant">Reduced motion</span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              {sortedHospitals.map((h, idx) => {
                const isAssigned = h.id === assignedId;
                const bypassInfo = bypassedMap.get(h.id);
                const hEta = getEta(h);
                const proximityTag = idx === 0 ? 'NEAREST' : idx >= sortedHospitals.length - 2 ? 'FAR' : null;
                const disposition = isAssigned
                  ? 'Assigned Target'
                  : bypassInfo
                  ? 'Bypassed'
                  : 'Standby';

                const dispositionClass = isAssigned
                  ? 'bg-stable-container text-on-stable-container border-stable'
                  : bypassInfo
                  ? 'bg-critical-container text-on-critical-container border-critical/50'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant';

                return (
                  <div
                    key={`strip-${h.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-sm bg-surface-container-low border border-outline-variant text-[12px] leading-[16px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-on-surface tabular-nums shrink-0">
                        {hEta}m
                      </span>
                      <span className="font-semibold text-on-surface truncate">{h.name}</span>
                      <span className="text-on-surface-variant truncate hidden sm:inline">({h.area})</span>
                      {proximityTag && (
                        <span className="font-mono text-[9.5px] leading-[12px] px-1 py-0.5 rounded-sm bg-surface-container border border-outline-variant text-on-surface-variant shrink-0">
                          {proximityTag}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        ICU:{h.ICU_Beds} · Burn:{h.Burn_Beds} · Gen:{h.General_Beds}
                      </span>
                      <span
                        className={`font-mono text-[10px] leading-[13px] font-semibold px-1.5 py-0.5 rounded-sm border ${dispositionClass}`}
                      >
                        {disposition}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
