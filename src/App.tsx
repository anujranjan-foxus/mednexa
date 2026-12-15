import { useEffect, useRef, useState } from 'react';
import { CorridorTransitProgress } from './components/CorridorTransitProgress';
import { DispatchConsole } from './components/DispatchConsole';
import { HospitalERPortal } from './components/HospitalERPortal';
import { TopHeader } from './components/TopHeader';
import { postBedUpdateWebhook, runWebhookTriage } from './config/webhooks';
import { cloneHospitals, DEMO_PRESETS, INITIAL_HOSPITALS, STORAGE_KEYS } from './data/pranaData';
import type { BedField, ConsoleTab, Hospital, TriageResult } from './types/triage';
import { runLocalTriage } from './utils/triageEngine';

const THEME_STORAGE_KEY = 'mednexa_theme_v1';
const SIM_STORAGE_KEY = 'pranaroute_sim_v1';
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
    safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS))
  );

  const [activeTriage, setActiveTriage] = useState<TriageResult>(() => {
    const saved = safeGetStorage<TriageResult | null>(STORAGE_KEYS.activeTriage, null);
    if (saved) return saved;
    const initial = runLocalTriage(DEMO_PRESETS[0].transcript, cloneHospitals(INITIAL_HOSPITALS));
    safeSetStorage(STORAGE_KEYS.activeTriage, initial);
    return initial;
  });

  const [briefs, setBriefs] = useState<TriageResult[]>(() => {
    const saved = safeGetStorage<TriageResult[] | null>(STORAGE_KEYS.briefs, null);
    if (saved && saved.length > 0) return saved;
    const initial = [activeTriage];
    safeSetStorage(STORAGE_KEYS.briefs, initial);
    return initial;
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [simState, setSimState] = useState<SimState>(() => {
    const saved = safeGetStorage<SimState | null>(SIM_STORAGE_KEY, null);
    if (saved && saved.dispatchId === activeTriage.id) return saved;
    return {
      dispatchId: activeTriage.id,
      progress: 0.12,
      playing: Boolean(activeTriage.assignedHospital),
    };
  });

  const [pipelineStep, setPipelineStep] = useState<number>(4);
  const [pipelineStatus, setPipelineStatus] = useState<'READY' | 'RUNNING' | 'DISPATCHED'>('READY');
  const timerRef = useRef<number | null>(null);
  const hospitalsRef = useRef<Hospital[]>(hospitals);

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
    if (!simState.playing || prefersReducedMotion || !activeTriage.assignedHospital) {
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
  }, [simState.playing, prefersReducedMotion, activeTriage.assignedHospital, simState.dispatchId]);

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
      if (
        e.key === STORAGE_KEYS.hospitals ||
        e.key === STORAGE_KEYS.briefs ||
        e.key === STORAGE_KEYS.activeTriage
      ) {
        setHospitals(safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS)));
        setBriefs((prev) => safeGetStorage<TriageResult[]>(STORAGE_KEYS.briefs, prev));
        setActiveTriage((prev) => safeGetStorage<TriageResult>(STORAGE_KEYS.activeTriage, prev));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const handleRunTriage = (inputTranscript: string) => {
    if (!inputTranscript || pipelineStatus === 'RUNNING') return;

    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }

    setPipelineStatus('RUNNING');
    setPipelineStep(0);

    const webhookPromise = runWebhookTriage(inputTranscript, hospitalsRef.current);

    let step = 0;
    timerRef.current = window.setInterval(() => {
      step += 1;
      if (step <= 4) {
        setPipelineStep(step);
      } else {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }

        void webhookPromise.then((webhookResult) => {
          const currentHospitals = hospitalsRef.current;
          const result = webhookResult ?? runLocalTriage(inputTranscript, currentHospitals);

          // Invalid / non-emergency queries do not lock beds or create hospital ER briefs
          if (result.severity === 'INVALID') {
            setActiveTriage(result);
            safeSetStorage(STORAGE_KEYS.activeTriage, result);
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

          const nextHospitals = currentHospitals.map((h) => {
            if (result.assignedHospital && h.id === result.assignedHospital.id) {
              return {
                ...h,
                [result.requiredBedField]: Math.max(0, h[result.requiredBedField] - 1),
              };
            }
            return h;
          });

          hospitalsRef.current = nextHospitals;
          setHospitals(nextHospitals);
          setActiveTriage(result);
          setBriefs((prevBriefs) => {
            const nextBriefs = [result, ...prevBriefs];
            safeSetStorage(STORAGE_KEYS.briefs, nextBriefs);
            return nextBriefs;
          });

          const nextSim: SimState = {
            dispatchId: result.id,
            progress: 0,
            playing: Boolean(result.assignedHospital),
          };
          setSimState(nextSim);

          safeSetStorage(STORAGE_KEYS.hospitals, nextHospitals);
          safeSetStorage(STORAGE_KEYS.activeTriage, result);
          safeSetStorage(SIM_STORAGE_KEY, nextSim);
          setPipelineStatus('DISPATCHED');
        });
      }
    }, 180);
  };

  const handleSendErPrepOverview = (triageId: string) => {
    const sentAt = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setActiveTriage((prev) => {
      if (prev.id !== triageId) return prev;
      const updated = { ...prev, erPrepSentAt: sentAt };
      safeSetStorage(STORAGE_KEYS.activeTriage, updated);
      return updated;
    });

    setBriefs((prev) => {
      const updated = prev.map((b) => (b.id === triageId ? { ...b, erPrepSentAt: sentAt } : b));
      safeSetStorage(STORAGE_KEYS.briefs, updated);
      return updated;
    });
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

  const handleResetDemo = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const freshHospitals = cloneHospitals(INITIAL_HOSPITALS);
    const defaultTranscript = DEMO_PRESETS[0].transcript;
    const initialTriage = runLocalTriage(defaultTranscript, freshHospitals);
    const initialBriefs = [initialTriage];
    const nextSim: SimState = {
      dispatchId: initialTriage.id,
      progress: 0.12,
      playing: true,
    };

    hospitalsRef.current = freshHospitals;
    setHospitals(freshHospitals);
    setTranscript(defaultTranscript);
    setActiveTriage(initialTriage);
    setBriefs(initialBriefs);
    setSimState(nextSim);
    setPipelineStep(4);
    setPipelineStatus('READY');

    safeSetStorage(STORAGE_KEYS.hospitals, freshHospitals);
    safeSetStorage(STORAGE_KEYS.activeTriage, initialTriage);
    safeSetStorage(STORAGE_KEYS.briefs, initialBriefs);
    safeSetStorage(SIM_STORAGE_KEY, nextSim);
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
      dispatchId: activeTriage.id,
      progress: 0,
      playing: !prefersReducedMotion,
    };
    setSimState(next);
    safeSetStorage(SIM_STORAGE_KEY, next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface font-body">
      <TopHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        briefCount={briefs.length}
        onResetDemo={handleResetDemo}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="flex-1 w-full max-w-[1680px] mx-auto p-2.5 md:p-3 flex flex-col">
        {activeTab === 'dispatch' && (
          <DispatchConsole
            transcript={transcript}
            onChangeTranscript={setTranscript}
            activeTriage={activeTriage}
            pipelineStep={pipelineStep}
            pipelineStatus={pipelineStatus}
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
            activeTriageId={activeTriage.id}
            simProgress={simState.progress}
            prefersReducedMotion={prefersReducedMotion}
            onAdjustBed={handleAdjustBed}
          />
        )}
      </main>
    </div>
  );
}
