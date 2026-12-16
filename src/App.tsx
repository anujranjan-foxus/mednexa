import { useCallback, useEffect, useRef, useState } from 'react';
import { CorridorTransitProgress } from './components/CorridorTransitProgress';
import { DispatchConsole } from './components/DispatchConsole';
import { HospitalERPortal } from './components/HospitalERPortal';
import { TopHeader } from './components/TopHeader';
import {
  postBedUpdateWebhook,
  runLiveTriageStream,
  type StreamPartialPreview,
} from './config/webhooks';
import { cloneHospitals, DEMO_PRESETS, INITIAL_HOSPITALS, STORAGE_KEYS } from './data/pranaData';
import { getDefaultTreatmentsForHospital } from './data/treatmentPresets';
import type { BedField, ConsoleTab, Hospital, HospitalTreatment, TriageResult } from './types/triage';
import { runLocalTriage } from './utils/triageEngine';

const THEME_STORAGE_KEY = 'mednexa_theme_v1';
const SIM_STORAGE_KEY = 'mednexa_sim_v1';
const SIM_DURATION_SECONDS = 28;

interface SimState {
  dispatchId: string;
  progress: number;
  playing: boolean;
}

function safeGetStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage write failures
  }
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<ConsoleTab>('dispatch');
  const [transcript, setTranscript] = useState<string>(DEMO_PRESETS[0].transcript);

  const [hospitals, setHospitals] = useState<Hospital[]>(() =>
    cloneHospitals(
      safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS))
    )
  );

  // Never load stale cached triage results — always fetch live AI answers on launch
  const [activeTriage, setActiveTriage] = useState<TriageResult | null>(null);
  const [briefs, setBriefs] = useState<TriageResult[]>([]);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [simState, setSimState] = useState<SimState>({
    dispatchId: '',
    progress: 0.12,
    playing: false,
  });

  const [pipelineStep, setPipelineStep] = useState<number>(0);
  const [pipelineStatus, setPipelineStatus] = useState<'READY' | 'RUNNING' | 'DISPATCHED'>('RUNNING');
  const [livePreview, setLivePreview] = useState<StreamPartialPreview | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);

  const hospitalsRef = useRef<Hospital[]>(hospitals);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  useEffect(() => {
    hospitalsRef.current = hospitals;
  }, [hospitals]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (!simState.playing || prefersReducedMotion || !activeTriage?.assignedHospital) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastPersisted = 0;

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      setSimState((prev) => {
        if (!prev.playing) return prev;
        const nextProgress = Math.min(1, prev.progress + dt / SIM_DURATION_SECONDS);
        const stillPlaying = nextProgress < 1;
        const updated = {
          ...prev,
          progress: nextProgress,
          playing: stillPlaying,
        };
        if (now - lastPersisted > 800 || !stillPlaying) {
          lastPersisted = now;
          safeSetStorage(SIM_STORAGE_KEY, updated);
        }
        return updated;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simState.playing, prefersReducedMotion, activeTriage?.assignedHospital, simState.dispatchId]);

  const commitTriageResult = useCallback((result: TriageResult, lockBed: boolean) => {
    setTriageError(null);
    setLivePreview(null);
    setPipelineStep(4);

    if (result.severity === 'INVALID') {
      setActiveTriage(result);
      const idleSim: SimState = {
        dispatchId: result.id,
        progress: 0,
        playing: false,
      };
      setSimState(idleSim);
      safeSetStorage(SIM_STORAGE_KEY, idleSim);
      setPipelineStatus('READY');
      return;
    }

    const currentHospitals = hospitalsRef.current;
    const nextHospitals = lockBed
      ? currentHospitals.map((h) => {
          if (result.assignedHospital && h.id === result.assignedHospital.id) {
            return {
              ...h,
              [result.requiredBedField]: Math.max(0, h[result.requiredBedField] - 1),
            };
          }
          return h;
        })
      : currentHospitals;

    if (lockBed) {
      hospitalsRef.current = nextHospitals;
      setHospitals(nextHospitals);
      safeSetStorage(STORAGE_KEYS.hospitals, nextHospitals);
    }

    setActiveTriage(result);
    setBriefs((prevBriefs) => {
      if (!lockBed && prevBriefs.length > 0) return prevBriefs;
      return [result, ...prevBriefs.slice(0, 19)];
    });

    const nextSim: SimState = {
      dispatchId: result.id,
      progress: lockBed ? 0 : 0.12,
      playing: Boolean(result.assignedHospital),
    };
    setSimState(nextSim);
    safeSetStorage(SIM_STORAGE_KEY, nextSim);
    setPipelineStatus('DISPATCHED');
  }, []);

  const executeLiveTriage = useCallback(
    async (inputTranscript: string, options?: { lockBed?: boolean }) => {
      const clean = inputTranscript.trim();
      if (!clean) return;

      const lockBed = options?.lockBed ?? true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++requestSeqRef.current;

      setPipelineStatus('RUNNING');
      setPipelineStep(1);
      setLivePreview(null);
      setTriageError(null);

      const outcome = await runLiveTriageStream(clean, hospitalsRef.current, {
        signal: controller.signal,
        onStage: (step) => {
          if (requestSeqRef.current === seq) {
            setPipelineStep(step);
          }
        },
        onPartial: (preview) => {
          if (requestSeqRef.current === seq) {
            setLivePreview(preview);
          }
        },
      });

      if (requestSeqRef.current !== seq || outcome.status === 'aborted') {
        return;
      }

      if (outcome.status === 'ok') {
        commitTriageResult(outcome.result, lockBed);
        return;
      }

      if (outcome.status === 'unconfigured') {
        const localResult = runLocalTriage(clean, hospitalsRef.current);
        commitTriageResult(localResult, lockBed);
        return;
      }

      setLivePreview(null);
      setPipelineStatus('READY');
      setPipelineStep(0);
      setTriageError(outcome.message);
    },
    [commitTriageResult]
  );

  // Fetch direct live AI assessment for initial call on mount
  useEffect(() => {
    void executeLiveTriage(DEMO_PRESETS[0].transcript, { lockBed: false });
    return () => {
      abortRef.current?.abort();
    };
  }, [executeLiveTriage]);

  const handleRunTriage = (inputTranscript: string) => {
    void executeLiveTriage(inputTranscript, { lockBed: true });
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setTheme(e.newValue);
      }
      if (e.key === SIM_STORAGE_KEY) {
        const nextSim = safeGetStorage<SimState | null>(SIM_STORAGE_KEY, null);
        if (nextSim) setSimState(nextSim);
      }
      if (e.key === STORAGE_KEYS.hospitals) {
        setHospitals(safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS)));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleSendErPrepOverview = (triageId: string) => {
    const sentAt = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setActiveTriage((prev) => {
      if (!prev || prev.id !== triageId) return prev;
      return { ...prev, erPrepSentAt: sentAt };
    });

    setBriefs((prev) => prev.map((b) => (b.id === triageId ? { ...b, erPrepSentAt: sentAt } : b)));
  };

  const handleAdjustBed = (hospitalId: string, field: BedField, delta: number) => {
    let updatedHospital: Hospital | null = null;
    const next = hospitalsRef.current.map((h) => {
      if (h.id === hospitalId) {
        updatedHospital = { ...h, [field]: Math.max(0, h[field] + delta) };
        return updatedHospital;
      }
      return h;
    });
    hospitalsRef.current = next;
    setHospitals(next);
    safeSetStorage(STORAGE_KEYS.hospitals, next);
    if (updatedHospital) {
      void postBedUpdateWebhook(updatedHospital, field, delta);
    }
  };

  const handleToggleHospitalTreatment = (hospitalId: string, treatmentId: string) => {
    const next = hospitalsRef.current.map((h) => {
      if (h.id !== hospitalId) return h;
      const baseTreatments = h.treatments ?? getDefaultTreatmentsForHospital(h);
      return {
        ...h,
        treatments: baseTreatments.map((t) =>
          t.id === treatmentId ? { ...t, isProvided: !t.isProvided } : t
        ),
      };
    });
    hospitalsRef.current = next;
    setHospitals(next);
    safeSetStorage(STORAGE_KEYS.hospitals, next);
  };

  const handleAddHospitalTreatment = (
    hospitalId: string,
    treatment: Omit<HospitalTreatment, 'id'>
  ): { ok: boolean; error?: string } => {
    const normalizedNew = treatment.name.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!normalizedNew) {
      return { ok: false, error: 'Please enter a treatment name.' };
    }

    const targetHospital = hospitalsRef.current.find((h) => h.id === hospitalId);
    if (!targetHospital) {
      return { ok: false, error: 'Hospital not found.' };
    }

    const existingList = targetHospital.treatments ?? getDefaultTreatmentsForHospital(targetHospital);
    const alreadyPresent = existingList.some(
      (t) => t.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedNew
    );

    if (alreadyPresent) {
      return { ok: false, error: 'treatment already present' };
    }

    const created: HospitalTreatment = {
      id: `${hospitalId}-treat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: treatment.name.trim().replace(/\s+/g, ' '),
      category: treatment.category.trim() || 'Custom',
      isProvided: treatment.isProvided,
      isCustom: treatment.isCustom,
    };

    const next = hospitalsRef.current.map((h) => {
      if (h.id !== hospitalId) return h;
      const currentTreatments = h.treatments ?? getDefaultTreatmentsForHospital(h);
      return {
        ...h,
        treatments: [created, ...currentTreatments],
      };
    });

    hospitalsRef.current = next;
    setHospitals(next);
    safeSetStorage(STORAGE_KEYS.hospitals, next);
    return { ok: true };
  };

  const handleResetDemo = () => {
    const freshHospitals = cloneHospitals(INITIAL_HOSPITALS);
    const defaultTranscript = DEMO_PRESETS[0].transcript;

    hospitalsRef.current = freshHospitals;
    setHospitals(freshHospitals);
    setTranscript(defaultTranscript);
    setBriefs([]);
    setActiveTriage(null);

    safeSetStorage(STORAGE_KEYS.hospitals, freshHospitals);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.activeTriage);
      window.localStorage.removeItem(STORAGE_KEYS.briefs);
    } catch {
      // ignore
    }

    void executeLiveTriage(defaultTranscript, { lockBed: false });
  };

  const handleToggleSimPlay = () => {
    setSimState((prev) => {
      const restarted = prev.progress >= 1 ? 0 : prev.progress;
      const next = {
        ...prev,
        progress: restarted,
        playing: !prev.playing,
      };
      safeSetStorage(SIM_STORAGE_KEY, next);
      return next;
    });
  };

  const handleReplaySim = () => {
    const next: SimState = {
      dispatchId: activeTriage?.id ?? '',
      progress: 0,
      playing: !prefersReducedMotion,
    };
    setSimState(next);
    safeSetStorage(SIM_STORAGE_KEY, next);
  };

  return (
    <div
      className={`min-h-screen flex flex-col bg-surface text-on-surface font-body ${
        activeTab === 'dispatch' ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <TopHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        briefCount={briefs.length}
        onResetDemo={handleResetDemo}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main
        className={`flex-1 w-full max-w-[1680px] mx-auto p-2 flex flex-col ${
          activeTab === 'dispatch' ? 'lg:min-h-0 lg:overflow-hidden' : 'md:p-3'
        }`}
      >
        {activeTab === 'dispatch' && (
          <DispatchConsole
            transcript={transcript}
            onChangeTranscript={setTranscript}
            activeTriage={activeTriage}
            pipelineStep={pipelineStep}
            pipelineStatus={pipelineStatus}
            livePreview={livePreview}
            triageError={triageError}
            onRunTriage={handleRunTriage}
            onSendErPrepOverview={handleSendErPrepOverview}
          />
        )}

        {activeTab === 'corridor' && (
          <CorridorTransitProgress
            activeTriage={activeTriage}
            hospitals={hospitals}
            simProgress={simState.progress}
            simPlaying={simState.playing}
            prefersReducedMotion={prefersReducedMotion}
            onTogglePlay={handleToggleSimPlay}
            onReplay={handleReplaySim}
          />
        )}

        {activeTab === 'er-portal' && (
          <HospitalERPortal
            hospitals={hospitals}
            briefs={briefs}
            activeTriageId={activeTriage?.id ?? ''}
            simProgress={simState.progress}
            prefersReducedMotion={prefersReducedMotion}
            onAdjustBed={handleAdjustBed}
            onToggleTreatment={handleToggleHospitalTreatment}
            onAddTreatment={handleAddHospitalTreatment}
          />
        )}
      </main>
    </div>
  );
}
