import { useCallback, useEffect, useRef, useState } from 'react';
import { CorridorTransitProgress } from './components/CorridorTransitProgress';
import { DispatchConsole } from './components/DispatchConsole';
import { HospitalERPortal } from './components/HospitalERPortal';
import { TopHeader } from './components/TopHeader';
import {
  fetchLiveAdvisory,
  fetchSharedState,
  postBedUpdateWebhook,
  pushSharedState,
  runLiveTriageStream,
  type SharedSystemPayload,
  type StreamPartialPreview,
} from './config/webhooks';
import { cloneHospitals, DEMO_PRESETS, INITIAL_HOSPITALS, STORAGE_KEYS } from './data/pranaData';
import { getDefaultTreatmentsForHospital } from './data/treatmentPresets';
import type { BedField, ConsoleTab, Hospital, HospitalTreatment, TriageResult } from './types/triage';
import { stripHumanNamesFromTranscript } from './utils/privacySanitizer';
import { generateLocalAdvisory, runLocalTriage } from './utils/triageEngine';

const THEME_STORAGE_KEY = 'mednexa_theme_v1';
const SIM_STORAGE_KEY = 'mednexa_sim_v1';
const SYNC_CHANNEL_NAME = 'mednexa_sync_channel_v1';
const SIM_DURATION_SECONDS = 28;

interface SimState {
  dispatchId: string;
  progress: number;
  playing: boolean;
}

interface SyncBroadcastMessage {
  type: 'STATE_SYNC';
  originId: string;
  hospitals?: Hospital[];
  briefs?: TriageResult[];
  activeTriage?: TriageResult | null;
}

function getTabFromPathname(pathname: string): ConsoleTab {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/erhospitalportal' || clean.startsWith('/erhospitalportal/')) {
    return 'er-portal';
  }
  if (clean === '/corridor' || clean.startsWith('/corridor/')) {
    return 'corridor';
  }
  return 'dispatch';
}

function getPathnameForTab(tab: ConsoleTab): string {
  if (tab === 'er-portal') return '/erhospitalportal';
  if (tab === 'corridor') return '/corridor';
  return '/';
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
  const [activeTab, setActiveTab] = useState<ConsoleTab>(() =>
    typeof window !== 'undefined' ? getTabFromPathname(window.location.pathname) : 'dispatch'
  );
  const [transcript, setTranscript] = useState<string>(DEMO_PRESETS[0].transcript);

  const [hospitals, setHospitals] = useState<Hospital[]>(() =>
    cloneHospitals(
      safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS))
    )
  );

  // Never pre-populate clinical assessment, unit tier, specialty, or hospital until "Run Dispatch" is clicked
  const [activeTriage, setActiveTriage] = useState<TriageResult | null>(null);
  const [briefs, setBriefs] = useState<TriageResult[]>(() =>
    safeGetStorage<TriageResult[]>(STORAGE_KEYS.briefs, [])
  );

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [simState, setSimState] = useState<SimState>(() =>
    safeGetStorage<SimState>(SIM_STORAGE_KEY, {
      dispatchId: '',
      progress: 0.12,
      playing: false,
    })
  );

  const [pipelineStep, setPipelineStep] = useState<number>(0);
  const [pipelineStatus, setPipelineStatus] = useState<'READY' | 'RUNNING' | 'DISPATCHED'>('READY');
  const [livePreview, setLivePreview] = useState<StreamPartialPreview | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);

  // Silent 15-second Dispatcher Follow-Up & Clinical Advisory state (strictly 2 suggestions, no exceptions)
  const [advisorySuggestions, setAdvisorySuggestions] = useState<string[]>([]);
  const [advisoryUpdatedAt, setAdvisoryUpdatedAt] = useState<string | null>(null);
  const [advisorySource, setAdvisorySource] = useState<'gemini-live' | 'local-fallback' | null>(null);

  const hospitalsRef = useRef<Hospital[]>(hospitals);
  const briefsRef = useRef<TriageResult[]>(briefs);
  const activeTriageRef = useRef<TriageResult | null>(activeTriage);
  const transcriptRef = useRef<string>(transcript);
  const advisoryAbortRef = useRef<AbortController | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const tabOriginIdRef = useRef<string>(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    hospitalsRef.current = hospitals;
  }, [hospitals]);

  useEffect(() => {
    briefsRef.current = briefs;
  }, [briefs]);

  useEffect(() => {
    activeTriageRef.current = activeTriage;
  }, [activeTriage]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  // URL route syncing (/ , /corridor , /erhospitalportal)
  const handleSelectTab = useCallback((tab: ConsoleTab) => {
    setActiveTab(tab);
    const targetPath = getPathnameForTab(tab);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(getTabFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Broadcast + server sync helper so separate /erhospitalportal page stays live-synced
  const syncAcrossPages = useCallback(
    (payload: {
      hospitals?: Hospital[];
      briefs?: TriageResult[];
      activeTriage?: TriageResult | null;
    }) => {
      if (payload.hospitals !== undefined) {
        safeSetStorage(STORAGE_KEYS.hospitals, payload.hospitals);
      }
      if (payload.briefs !== undefined) {
        safeSetStorage(STORAGE_KEYS.briefs, payload.briefs);
      }

      if (broadcastChannelRef.current) {
        const msg: SyncBroadcastMessage = {
          type: 'STATE_SYNC',
          originId: tabOriginIdRef.current,
          ...payload,
        };
        try {
          broadcastChannelRef.current.postMessage(msg);
        } catch {
          // ignore closed channel
        }
      }

      void pushSharedState(payload);
    },
    []
  );

  // Initialize BroadcastChannel, server state hydration, and SSE /api/state/stream subscription
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      broadcastChannelRef.current = channel;
      channel.onmessage = (event: MessageEvent<SyncBroadcastMessage>) => {
        const msg = event.data;
        if (!msg || msg.type !== 'STATE_SYNC' || msg.originId === tabOriginIdRef.current) return;

        if (Array.isArray(msg.hospitals)) {
          const hydrated = cloneHospitals(msg.hospitals);
          hospitalsRef.current = hydrated;
          setHospitals(hydrated);
          safeSetStorage(STORAGE_KEYS.hospitals, hydrated);
        }
        if (Array.isArray(msg.briefs)) {
          briefsRef.current = msg.briefs;
          setBriefs(msg.briefs);
          safeSetStorage(STORAGE_KEYS.briefs, msg.briefs);
        }
        if (msg.activeTriage !== undefined) {
          activeTriageRef.current = msg.activeTriage;
          setActiveTriage(msg.activeTriage);
          if (msg.activeTriage === null) {
            setPipelineStatus('READY');
            setPipelineStep(0);
          } else {
            setPipelineStatus(msg.activeTriage.severity === 'INVALID' ? 'READY' : 'DISPATCHED');
            setPipelineStep(4);
          }
        }
      };
    }

    let active = true;
    void fetchSharedState().then((remote) => {
      if (!active || !remote || remote.version === 0) return;
      if (Array.isArray(remote.hospitals)) {
        const hydrated = cloneHospitals(remote.hospitals);
        hospitalsRef.current = hydrated;
        setHospitals(hydrated);
        safeSetStorage(STORAGE_KEYS.hospitals, hydrated);
      }
      if (Array.isArray(remote.briefs)) {
        briefsRef.current = remote.briefs;
        setBriefs(remote.briefs);
        safeSetStorage(STORAGE_KEYS.briefs, remote.briefs);
      }
    });

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource('/api/state/stream');
      eventSource.addEventListener('state', (ev: MessageEvent) => {
        try {
          const remote = JSON.parse(ev.data) as SharedSystemPayload;
          if (!remote || remote.version === 0) return;

          if (Array.isArray(remote.hospitals)) {
            const hydrated = cloneHospitals(remote.hospitals);
            hospitalsRef.current = hydrated;
            setHospitals(hydrated);
            safeSetStorage(STORAGE_KEYS.hospitals, hydrated);
          }
          if (Array.isArray(remote.briefs)) {
            briefsRef.current = remote.briefs;
            setBriefs(remote.briefs);
            safeSetStorage(STORAGE_KEYS.briefs, remote.briefs);
          }
        } catch {
          // ignore malformed SSE state
        }
      });
    }

    return () => {
      active = false;
      eventSource?.close();
      broadcastChannelRef.current?.close();
      broadcastChannelRef.current = null;
    };
  }, []);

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

  // Silent 15-second whole-transcript analyzer -> updates strictly 2 bullet suggestions every 15s, no exceptions
  // Uses local engine ONLY when offline; when online, strictly uses Live AI.
  const runSilentAdvisory = useCallback(async (textToAnalyze: string) => {
    const clean = stripHumanNamesFromTranscript(textToAnalyze);
    const nowTime = () =>
      new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

    if (clean.length === 0) {
      setAdvisorySuggestions([
        'Ask caller for exact symptom onset time, consciousness level, and breathing status.',
        'ADVISORY: Confirm exact Mumbai street landmark or building gate for ambulance access.',
      ]);
      setAdvisoryUpdatedAt(nowTime());
      setAdvisorySource(typeof navigator !== 'undefined' && navigator.onLine === false ? 'local-fallback' : 'gemini-live');
      return;
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      const localSuggestions = generateLocalAdvisory(clean).slice(0, 2);
      if (localSuggestions.length > 0) {
        setAdvisorySuggestions(localSuggestions);
        setAdvisoryUpdatedAt(nowTime());
        setAdvisorySource('local-fallback');
      }
      return;
    }

    advisoryAbortRef.current?.abort();
    const controller = new AbortController();
    advisoryAbortRef.current = controller;

    const outcome = await fetchLiveAdvisory(clean, controller.signal);
    if (outcome.status === 'aborted') return;

    if (outcome.status === 'ok' && outcome.suggestions.length > 0) {
      setAdvisorySuggestions(outcome.suggestions.slice(0, 2));
      setAdvisoryUpdatedAt(outcome.updatedAt);
      setAdvisorySource(outcome.source);
      return;
    }

    // Only fall back to local advisory when offline or when server AI key is not configured
    if (
      outcome.status === 'unconfigured' ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      const localSuggestions = generateLocalAdvisory(clean).slice(0, 2);
      if (localSuggestions.length > 0) {
        setAdvisorySuggestions(localSuggestions);
        setAdvisoryUpdatedAt(nowTime());
        setAdvisorySource('local-fallback');
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'dispatch') return;

    const intervalId = window.setInterval(() => {
      void runSilentAdvisory(transcriptRef.current);
    }, 15000);

    return () => {
      window.clearInterval(intervalId);
      advisoryAbortRef.current?.abort();
    };
  }, [activeTab, runSilentAdvisory]);

  const commitTriageResult = useCallback(
    (result: TriageResult, lockBed: boolean) => {
      setTriageError(null);
      setLivePreview(null);
      setPipelineStep(4);

      if (result.copilotQuestions.length > 0) {
        setAdvisorySuggestions(result.copilotQuestions.slice(0, 2));
        setAdvisoryUpdatedAt(result.timestamp);
        setAdvisorySource(result.source === 'local-fallback' ? 'local-fallback' : 'gemini-live');
      }

      if (result.severity === 'INVALID') {
        activeTriageRef.current = result;
        setActiveTriage(result);
        const idleSim: SimState = {
          dispatchId: result.id,
          progress: 0,
          playing: false,
        };
        setSimState(idleSim);
        safeSetStorage(SIM_STORAGE_KEY, idleSim);
        setPipelineStatus('READY');
        syncAcrossPages({ activeTriage: result });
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
      }

      activeTriageRef.current = result;
      setActiveTriage(result);

      const currentBriefs = briefsRef.current;
      const nextBriefs =
        !lockBed && currentBriefs.length > 0
          ? currentBriefs
          : [result, ...currentBriefs.slice(0, 19)];
      briefsRef.current = nextBriefs;
      setBriefs(nextBriefs);

      const nextSim: SimState = {
        dispatchId: result.id,
        progress: lockBed ? 0 : 0.12,
        playing: Boolean(result.assignedHospital),
      };
      setSimState(nextSim);
      safeSetStorage(SIM_STORAGE_KEY, nextSim);
      setPipelineStatus('DISPATCHED');

      syncAcrossPages({
        hospitals: nextHospitals,
        briefs: nextBriefs,
        activeTriage: result,
      });
    },
    [syncAcrossPages]
  );

  const executeLiveTriage = useCallback(
    async (inputTranscript: string, options?: { lockBed?: boolean }) => {
      const clean = stripHumanNamesFromTranscript(inputTranscript);
      if (!clean) return;

      const lockBed = options?.lockBed ?? true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++requestSeqRef.current;

      const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOfflineNow) {
        const localResult = runLocalTriage(clean, hospitalsRef.current);
        commitTriageResult(localResult, lockBed);
        return;
      }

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

      // Use local engine ONLY if the device is offline; otherwise strictly no offline fallback
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const localResult = runLocalTriage(clean, hospitalsRef.current);
        commitTriageResult(localResult, lockBed);
        return;
      }

      setLivePreview(null);
      setPipelineStatus('READY');
      setPipelineStep(0);
      setTriageError(
        outcome.status === 'unconfigured'
          ? 'Live Gemini AI service unavailable on server while online. Check API key or server status.'
          : outcome.message
      );
    },
    [commitTriageResult]
  );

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
        const hydrated = cloneHospitals(
          safeGetStorage<Hospital[]>(STORAGE_KEYS.hospitals, cloneHospitals(INITIAL_HOSPITALS))
        );
        hospitalsRef.current = hydrated;
        setHospitals(hydrated);
      }
      if (e.key === STORAGE_KEYS.briefs) {
        const nextBriefs = safeGetStorage<TriageResult[]>(STORAGE_KEYS.briefs, []);
        briefsRef.current = nextBriefs;
        setBriefs(nextBriefs);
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

    const nextActive =
      activeTriageRef.current && activeTriageRef.current.id === triageId
        ? { ...activeTriageRef.current, erPrepSentAt: sentAt }
        : activeTriageRef.current;
    activeTriageRef.current = nextActive;
    setActiveTriage(nextActive);

    const nextBriefs = briefsRef.current.map((b) =>
      b.id === triageId ? { ...b, erPrepSentAt: sentAt } : b
    );
    briefsRef.current = nextBriefs;
    setBriefs(nextBriefs);

    syncAcrossPages({ briefs: nextBriefs, activeTriage: nextActive });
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
    syncAcrossPages({ hospitals: next });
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
    syncAcrossPages({ hospitals: next });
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
    syncAcrossPages({ hospitals: next });
    return { ok: true };
  };

  const handleResetDemo = () => {
    abortRef.current?.abort();
    advisoryAbortRef.current?.abort();
    const freshHospitals = cloneHospitals(INITIAL_HOSPITALS);
    const defaultTranscript = DEMO_PRESETS[0].transcript;

    hospitalsRef.current = freshHospitals;
    briefsRef.current = [];
    activeTriageRef.current = null;

    setHospitals(freshHospitals);
    setTranscript(defaultTranscript);
    setBriefs([]);
    setActiveTriage(null);
    setLivePreview(null);
    setTriageError(null);
    setPipelineStatus('READY');
    setPipelineStep(0);
    setAdvisorySuggestions([]);
    setAdvisoryUpdatedAt(null);
    setAdvisorySource(null);

    try {
      window.localStorage.removeItem(STORAGE_KEYS.activeTriage);
      window.localStorage.removeItem(STORAGE_KEYS.briefs);
    } catch {
      // ignore
    }

    syncAcrossPages({
      hospitals: freshHospitals,
      briefs: [],
      activeTriage: null,
    });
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
        activeTab === 'dispatch' ? 'xl:h-screen xl:overflow-hidden' : ''
      }`}
    >
      <TopHeader
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        briefCount={briefs.length}
        onResetDemo={handleResetDemo}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main
        className={`flex-1 w-full max-w-[1680px] mx-auto p-2 md:p-3 xl:p-2 flex flex-col ${
          activeTab === 'dispatch' ? 'xl:min-h-0 xl:overflow-hidden' : 'xl:p-3'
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
            advisorySuggestions={advisorySuggestions}
            advisoryUpdatedAt={advisoryUpdatedAt}
            advisorySource={advisorySource}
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
