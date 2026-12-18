import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Circle,
  ClipboardList,
  Download,
  MessageSquare,
  Mic,
  Phone,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  Stethoscope,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { StreamPartialPreview } from '../config/webhooks';
import { DEMO_PRESETS } from '../data/pranaData';
import type { TriageResult } from '../types/triage';
import { downloadPatientOverviewReport } from '../utils/patientReport';
import { stripHumanNamesFromTranscript } from '../utils/privacySanitizer';

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

interface DispatchConsoleProps {
  transcript: string;
  onChangeTranscript: (val: string) => void;
  activeTriage: TriageResult | null;
  pipelineStep: number;
  pipelineStatus: 'READY' | 'RUNNING' | 'DISPATCHED';
  livePreview: StreamPartialPreview | null;
  triageError: string | null;
  advisorySuggestions: string[];
  advisoryUpdatedAt: string | null;
  advisorySource: 'gemini-live' | 'local-fallback' | null;
  onRunTriage: (transcript: string) => void;
  onSendErPrepOverview: (triageId: string) => void;
}

const PIPELINE_LABELS = [
  '1. Red Flag Extraction',
  '2. Clinical Classification',
  '3. Near-Far Bed Lookup',
  '4. ER Bed Allocation',
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording'));
    reader.readAsDataURL(blob);
  });
}

export function DispatchConsole({
  transcript,
  onChangeTranscript,
  activeTriage,
  pipelineStep,
  pipelineStatus,
  livePreview,
  triageError,
  advisorySuggestions,
  advisoryUpdatedAt,
  advisorySource,
  onRunTriage,
  onSendErPrepOverview,
}: DispatchConsoleProps) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micLang, setMicLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [interimText, setInterimText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [micStatusMsg, setMicStatusMsg] = useState<string | null>(null);

  const isListeningRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const transcriptRef = useRef(transcript);
  const receivedSpeechTextRef = useRef(false);
  const speechErroredRef = useRef(false);
  const micLangRef = useRef<'en-IN' | 'hi-IN'>(micLang);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    micLangRef.current = micLang;
  }, [micLang]);

  const stopAudioMeterAndStream = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  };

  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopAudioMeterAndStream();
    };
  }, []);

  const appendToTranscript = (addition: string) => {
    const clean = stripHumanNamesFromTranscript(addition);
    if (!clean) return;
    const prev = stripHumanNamesFromTranscript(transcriptRef.current);
    const updated = prev ? `${prev} ${clean}` : clean;
    transcriptRef.current = updated;
    onChangeTranscript(updated);
  };

  const transcribeRecordedAudio = async (chunks: Blob[], mimeType: string) => {
    if (chunks.length === 0) return;
    const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
    if (blob.size < 400) return;

    setIsTranscribing(true);
    setMicStatusMsg('Transcribing recorded audio');
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: blob.type || 'audio/webm',
          languageHint: micLangRef.current,
        }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (res.ok && data.transcript) {
        appendToTranscript(data.transcript);
        setMicStatusMsg('Audio transcribed to transcript field.');
      } else {
        setMicStatusMsg(
          data.error || 'Audio transcription failed. Enter or edit caller transcript manually.'
        );
      }
    } catch {
      setMicStatusMsg('Audio transcription unavailable. Enter transcript manually or select a scenario.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const stopListening = () => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimText('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopAudioMeterAndStream();
      }
    } else {
      stopAudioMeterAndStream();
    }
  };

  const startSpeechRecognition = (lang: 'en-IN' | 'hi-IN') => {
    const win = window as SpeechRecognitionWindow;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return false;

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setMicStatusMsg(`Recording active (${lang})`);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            finalChunk += piece + ' ';
          } else {
            interimChunk += piece;
          }
        }
        setInterimText(stripHumanNamesFromTranscript(interimChunk));
        if (finalChunk.trim()) {
          receivedSpeechTextRef.current = true;
          appendToTranscript(finalChunk);
          setInterimText('');
        }
      };

      recognition.onerror = (ev: SpeechRecognitionErrorEvent) => {
        if (ev.error === 'no-speech') return;
        speechErroredRef.current = true;
        if (ev.error === 'not-allowed') {
          setMicStatusMsg('Microphone permission denied in browser settings.');
          stopListening();
        } else {
          setMicStatusMsg('Capturing audio stream for transcription on stop.');
        }
      };

      recognition.onend = () => {
        if (isListeningRef.current && !speechErroredRef.current) {
          try {
            recognition.start();
          } catch {
            // ignore
          }
        }
      };

      recognition.start();
      return true;
    } catch {
      return false;
    }
  };

  const handleMicToggle = async () => {
    if (isListening) {
      stopListening();
      return;
    }

    receivedSpeechTextRef.current = false;
    speechErroredRef.current = false;
    audioChunksRef.current = [];
    setInterimText('');

    const hasMedia = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const win = window as SpeechRecognitionWindow;
    const hasSpeechRec = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);

    if (!hasMedia && !hasSpeechRec) {
      setMicStatusMsg('Microphone capture unavailable in this browser. Enter transcript manually.');
      return;
    }

    try {
      if (hasMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            if (!isListeningRef.current) return;
            analyser.getByteTimeDomainData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = (dataArray[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / dataArray.length);
            setAudioLevel(Math.min(100, Math.round(rms * 320)));
            rafRef.current = requestAnimationFrame(updateLevel);
          };
          isListeningRef.current = true;
          rafRef.current = requestAnimationFrame(updateLevel);
        }

        if (typeof MediaRecorder !== 'undefined') {
          const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
          const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
          const recorder = supportedMime
            ? new MediaRecorder(stream, { mimeType: supportedMime })
            : new MediaRecorder(stream);

          mediaRecorderRef.current = recorder;
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              audioChunksRef.current.push(e.data);
            }
          };
          recorder.onstop = () => {
            const chunks = [...audioChunksRef.current];
            const mime = recorder.mimeType || supportedMime || 'audio/webm';
            stopAudioMeterAndStream();
            if (!receivedSpeechTextRef.current) {
              void transcribeRecordedAudio(chunks, mime);
            } else {
              setMicStatusMsg('Speech transcript captured.');
            }
          };
          recorder.start(500);
        }
      }

      isListeningRef.current = true;
      setIsListening(true);

      const startedSpeech = startSpeechRecognition(micLang);
      if (!startedSpeech) {
        setMicStatusMsg('Recording audio. Select Stop Mic to transcribe.');
      }
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
      stopAudioMeterAndStream();
      setMicStatusMsg('Microphone access blocked or unavailable.');
    }
  };

  const handleLanguageSwitch = (nextLang: 'en-IN' | 'hi-IN') => {
    setMicLang(nextLang);
    micLangRef.current = nextLang;
    if (isListening && recognitionRef.current) {
      speechErroredRef.current = true;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      speechErroredRef.current = false;
      startSpeechRecognition(nextLang);
    }
  };

  const isRunning = pipelineStatus === 'RUNNING';
  const displaySeverity =
    (isRunning && livePreview?.severity ? livePreview.severity : activeTriage?.severity) || 'PENDING';
  const isInvalid = displaySeverity === 'INVALID';
  const canSendErPrep = Boolean(activeTriage?.assignedHospital) && !isInvalid && !isRunning;
  const canDownloadReport = Boolean(activeTriage) && !isInvalid && !isRunning;

  const assignedEta =
    activeTriage?.assignedEtaMins ?? activeTriage?.assignedHospital?.ETA_From_Powai ?? null;

  const severityBadgeClass =
    displaySeverity === 'CRITICAL'
      ? 'bg-critical-container text-on-critical-container border-critical'
      : displaySeverity === 'URGENT'
      ? 'bg-urgent-container text-on-urgent-container border-urgent'
      : displaySeverity === 'INVALID' || displaySeverity === 'PENDING'
      ? 'bg-surface-container-low text-on-surface border-outline'
      : 'bg-stable-container text-on-stable-container border-stable';

  const flagBadgeClass =
    displaySeverity === 'CRITICAL'
      ? 'bg-critical-container text-on-critical-container border-critical/40'
      : displaySeverity === 'URGENT'
      ? 'bg-urgent-container text-on-urgent-container border-urgent/40'
      : displaySeverity === 'INVALID' || displaySeverity === 'PENDING'
      ? 'bg-surface-container-low text-on-surface-variant border-outline-variant'
      : 'bg-stable-container text-on-stable-container border-stable/40';

  const displayedCategory =
    (isRunning && livePreview?.conditionCategory) || activeTriage?.conditionCategory || null;
  const displayedSummary =
    (isRunning && livePreview?.patientSummary) ||
    activeTriage?.patientSummary ||
    (isRunning
      ? 'Generating live clinical assessment...'
      : 'Click "Run Dispatch" to generate clinical assessment, unit tier, required specialty, and compatible hospital.');

  const displayedAdvisoryBullets = (
    advisorySuggestions.length > 0
      ? advisorySuggestions
      : activeTriage?.copilotQuestions ?? []
  ).slice(0, 2);

  return (
    <section
      role="tabpanel"
      id="panel-dispatch"
      aria-labelledby="tab-dispatch"
      tabIndex={0}
      className="flex-1 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 items-stretch xl:h-full xl:min-h-0"
    >
      {/* LEFT COLUMN: EMERGENCY CALL INTAKE */}
      <section
        id="col-intake"
        aria-labelledby="heading-intake"
        className="no-print md:col-span-1 xl:col-span-4 bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2 xl:min-h-0 xl:overflow-hidden"
      >
        <header className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2 shrink-0">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="heading-intake" className="font-headline text-[18px] leading-[22px] font-bold text-on-surface">
              Emergency Call Intake
            </h2>
          </div>

          <button
            type="button"
            aria-pressed={isListening}
            disabled={isTranscribing}
            onClick={handleMicToggle}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[36px] xl:min-h-[30px] rounded-sm border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap cursor-pointer ${
              isListening
                ? 'bg-critical-container text-on-critical-container border-critical'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container-highest'
            }`}
          >
            {isListening ? (
              <Square className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Mic className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="font-label text-[12px] leading-[16px] font-semibold tabular-nums">
              {isTranscribing
                ? 'Transcribing...'
                : isListening
                ? 'Stop Mic'
                : `Live Mic (${micLang})`}
            </span>
          </button>
        </header>

        {(isListening || isTranscribing || micStatusMsg) && (
          <div
            className="bg-surface-container-low border border-outline-variant rounded-sm p-2 flex flex-col gap-1 shrink-0"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] leading-[15px] text-on-surface-variant truncate">
                {micStatusMsg || 'Ready'}
              </span>
              <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label="Speech language">
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('en-IN')}
                  className={`px-1.5 py-0.5 rounded-sm font-mono text-[11px] font-semibold border cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
                    micLang === 'en-IN'
                      ? 'bg-primary-container text-on-primary-container border-primary-container'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant'
                  }`}
                >
                  en-IN
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('hi-IN')}
                  className={`px-1.5 py-0.5 rounded-sm font-mono text-[11px] font-semibold border cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
                    micLang === 'hi-IN'
                      ? 'bg-primary-container text-on-primary-container border-primary-container'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant'
                  }`}
                >
                  hi-IN
                </button>
              </div>
            </div>

            {isListening && (
              <div className="w-full h-1 bg-surface-container-highest overflow-hidden" aria-hidden="true">
                <div
                  className="h-full bg-on-surface transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, audioLevel / 100)})` }}
                />
              </div>
            )}

            {interimText && (
              <p className="font-body text-[11px] leading-[15px] text-on-surface italic truncate">
                &ldquo;{interimText}...&rdquo;
              </p>
            )}
          </div>
        )}

        {/* 3 Reference Scenarios */}
        <div className="flex flex-col gap-1 shrink-0">
          <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
            Reference Scenarios (Mumbai — Click to Load Transcript)
          </span>
          <div className="flex flex-col gap-1">
            {DEMO_PRESETS.map((preset) => {
              const isSelected = transcript.trim() === preset.transcript.trim();
              const tagClass =
                preset.key === 'cardiac' || preset.key === 'stroke'
                  ? 'text-on-critical-container bg-critical-container border-critical/40'
                  : preset.key === 'burn'
                  ? 'text-on-urgent-container bg-urgent-container border-urgent/40'
                  : 'text-on-stable-container bg-stable-container border-stable/40';

              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => {
                    onChangeTranscript(preset.transcript);
                  }}
                  className={`text-left px-2.5 py-1.5 min-h-[38px] xl:min-h-0 rounded-sm bg-surface-container-low border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'border-on-surface bg-surface-container-highest'
                      : 'border-outline-variant hover:border-outline'
                  }`}
                >
                  <span className="font-label text-[13px] leading-[17px] font-semibold text-on-surface truncate">
                    {preset.label}
                  </span>
                  <span
                    className={`font-mono text-[10px] leading-[13px] font-semibold border px-1.5 py-0.5 rounded-sm shrink-0 tabular-nums ${tagClass}`}
                  >
                    {preset.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Editable Transcript */}
        <div className="flex-1 flex flex-col gap-1 min-h-[76px]">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <label
              htmlFor="transcript-input"
              className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant"
            >
              Caller Transcript (English / Hindi / Hinglish)
            </label>
            {transcript.trim().length > 0 && (
              <button
                type="button"
                onClick={() => onChangeTranscript('')}
                className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface rounded-sm px-1 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="transcript-input"
            value={transcript}
            onChange={(e) => {
              const nextRaw = e.target.value;
              const isBulkOrPaste = Math.abs(nextRaw.length - transcript.length) > 1;
              const sanitized = stripHumanNamesFromTranscript(nextRaw, {
                onlyCompletedWords: !isBulkOrPaste,
              });
              onChangeTranscript(sanitized);
            }}
            onBlur={() => {
              const sanitized = stripHumanNamesFromTranscript(transcript);
              if (sanitized !== transcript) {
                onChangeTranscript(sanitized);
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && transcript.trim()) {
                e.preventDefault();
                const sanitized = stripHumanNamesFromTranscript(transcript);
                if (sanitized !== transcript) {
                  onChangeTranscript(sanitized);
                }
                if (sanitized) onRunTriage(sanitized);
              }
            }}
            placeholder="Record via Live Mic, select a scenario, or enter caller transcript (Ctrl+Enter to dispatch)."
            className="flex-1 w-full min-h-[110px] xl:min-h-[70px] rounded-sm bg-surface-container-lowest border border-outline-variant text-on-surface font-body text-[13.5px] leading-[19px] p-2.5 focus:border-on-surface focus:outline-none resize-none"
          />
        </div>

        {/* Primary Dispatch Action */}
        <button
          type="button"
          disabled={!transcript.trim() || isRunning}
          onClick={() => {
            const sanitized = stripHumanNamesFromTranscript(transcript);
            if (sanitized !== transcript) {
              onChangeTranscript(sanitized);
            }
            if (sanitized) onRunTriage(sanitized);
          }}
          className="w-full shrink-0 min-h-[42px] xl:min-h-0 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-sm bg-primary-container text-on-primary-container hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface cursor-pointer"
        >
          <Stethoscope className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-label text-[13.5px] leading-[18px] font-semibold">
            {isRunning ? 'Dispatching...' : 'Run Dispatch'}
          </span>
        </button>

        {/* 4-Step Pipeline Status (Compact 2x2) */}
        <div
          className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 flex flex-col gap-1.5 shrink-0"
          aria-live="polite"
        >
          <div className="flex items-center justify-between">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              Live Dispatch Pipeline
            </span>
            <span
              className={`font-mono text-[11px] leading-[14px] font-semibold tabular-nums ${
                pipelineStatus === 'RUNNING' ? 'text-urgent' : 'text-stable'
              }`}
            >
              {pipelineStatus}
            </span>
          </div>
          <ol className="grid grid-cols-2 gap-x-2 gap-y-1">
            {PIPELINE_LABELS.map((label, idx) => {
              const stepNum = idx + 1;
              const isDone = pipelineStatus !== 'RUNNING' ? Boolean(activeTriage) : pipelineStep >= stepNum;
              return (
                <li
                  key={label}
                  className="flex items-center gap-1.5 text-[12px] leading-[16px] text-on-surface tabular-nums truncate"
                >
                  {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-stable shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-outline shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="truncate">{label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* MIDDLE COLUMN: CLINICAL ASSESSMENT */}
      <section
        id="col-clinical"
        aria-labelledby="heading-clinical"
        className="no-print md:col-span-1 xl:col-span-4 bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-2 xl:min-h-0 xl:overflow-hidden"
      >
        <header className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ClipboardList className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="heading-clinical" className="font-headline text-[18px] leading-[22px] font-bold text-on-surface truncate">
              Clinical Assessment
            </h2>
          </div>
          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border shrink-0 ${severityBadgeClass}`}
          >
            {displaySeverity === 'CRITICAL' ? (
              <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : displaySeverity === 'URGENT' ? (
              <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : displaySeverity === 'INVALID' ? (
              <Ban className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="font-label text-[11px] leading-[15px] font-semibold">
              {isInvalid
                ? 'NO ACTION TAKEN'
                : displaySeverity === 'PENDING'
                ? isRunning
                  ? 'STREAMING'
                  : 'READY'
                : displaySeverity}
            </span>
          </span>
        </header>

        {triageError && (
          <div
            role="alert"
            className="bg-critical-container border border-critical rounded-sm p-2 flex items-center justify-between gap-2 shrink-0"
          >
            <span className="font-body text-[12px] leading-[16px] text-on-critical-container">
              Live AI error: {triageError}
            </span>
            <button
              type="button"
              onClick={() => {
                const sanitized = stripHumanNamesFromTranscript(transcript);
                if (sanitized !== transcript) onChangeTranscript(sanitized);
                if (sanitized) onRunTriage(sanitized);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-surface-container text-on-surface border border-critical font-label text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* NHM Guardrail / Screening Notice */}
        <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5 flex items-center gap-2 shrink-0">
          {isInvalid ? (
            <Ban className="w-3.5 h-3.5 text-on-surface shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-urgent shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <p className="font-body text-[11.5px] leading-[15px] text-on-surface-variant">
            {isInvalid
              ? 'No action taken. Unrelated / non-important call — no ambulance deployed or bed locked.'
              : 'NHM live clinical decision support. Physician verification required at ER handover.'}
          </p>
        </div>

        {/* Key Triage Metrics */}
        <div className="grid grid-cols-2 gap-2 shrink-0">
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-2 flex flex-col gap-0.5">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              Unit Tier
            </span>
            <span className="font-mono text-[14px] leading-[18px] font-semibold text-on-surface tabular-nums">
              {activeTriage?.ambulanceTier ?? (isRunning ? 'Evaluating...' : '--')}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-2 flex flex-col gap-0.5">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              Required Specialty
            </span>
            <span className="font-body text-[13px] leading-[17px] text-on-surface font-semibold truncate">
              {activeTriage?.requiredUnit ?? (isRunning ? 'Evaluating...' : '--')}
            </span>
          </div>
        </div>

        {displayedCategory && (
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant shrink-0">
              Protocol Classification
            </span>
            <span className="font-mono text-[11.5px] leading-[15px] font-semibold text-on-surface text-right truncate">
              {displayedCategory}
            </span>
          </div>
        )}

        {/* Clinical Summary & Red Flags */}
        <div className="flex flex-col gap-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              {isInvalid ? 'Intake Screening Disposition' : 'Clinical Summary & Red Flags'}
            </h3>
            {activeTriage?.source && !isRunning && (
              <span className="font-mono text-[10px] leading-[13px] text-on-surface-variant">
                {activeTriage.source === 'gemini-live'
                  ? 'Live Gemini AI'
                  : activeTriage.source === 'webhook-live'
                  ? 'Live Webhook'
                  : 'Local Engine'}
              </span>
            )}
          </div>
          <p className="font-body text-[13px] leading-[18px] text-on-surface bg-surface-container-low border border-outline-variant rounded-sm p-2.5">
            {displayedSummary}
          </p>
          {activeTriage && activeTriage.redFlags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {activeTriage.redFlags.map((flag) => (
                <span
                  key={flag}
                  className={`font-mono text-[11px] leading-[15px] font-medium px-1.5 py-0.5 rounded-sm border ${flagBadgeClass}`}
                >
                  {flag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Dispatcher Follow-Up & Clinical Advisory Prompts (Strictly 2 bullets, silent 7s updates) */}
        <div className="flex-1 min-h-0 bg-secondary-container border border-outline-variant rounded-sm p-2.5 flex flex-col gap-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-on-surface-variant" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="font-title text-[12.5px] leading-[16px] font-semibold text-on-secondary-container">
                Dispatcher Follow-Up &amp; Clinical Advisory
              </h3>
            </div>
            <span className="font-mono text-[11px] leading-[14px] text-on-surface-variant tabular-nums">
              {displayedAdvisoryBullets.length > 0
                ? `2 suggestions${advisoryUpdatedAt ? ` · ${advisoryUpdatedAt}` : ''}${
                    advisorySource === 'gemini-live' ? ' · Live' : ''
                  }`
                : 'Auto-sync 15s'}
            </span>
          </div>
          <ul className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 list-disc pl-4 text-[12.5px] leading-[17.5px] text-on-secondary-container pr-1">
            {displayedAdvisoryBullets.length > 0 ? (
              displayedAdvisoryBullets.map((q) => {
                const colonIdx = q.indexOf(':');
                const hasAdvisoryPrefix =
                  colonIdx > 0 &&
                  colonIdx < 30 &&
                  /ADVISORY|MEDICATION|CONTRAINDICATION/i.test(q.slice(0, colonIdx));
                return (
                  <li key={q}>
                    {hasAdvisoryPrefix ? (
                      <>
                        <span className="font-semibold text-on-surface">{q.slice(0, colonIdx + 1)}</span>
                        {q.slice(colonIdx + 1)}
                      </>
                    ) : (
                      q
                    )}
                  </li>
                );
              })
            ) : (
              <li className="text-on-surface-variant">
                Monitoring transcript — updates 2 bulleted suggestions every 15s.
              </li>
            )}
          </ul>
        </div>
      </section>

      {/* RIGHT COLUMN: COMPATIBILITY ROUTING & ER PREP OVERVIEW */}
      <section
        id="col-routing"
        aria-label="Hospital compatibility routing and ER prep overview"
        className="md:col-span-2 xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:flex xl:flex-col gap-2.5 xl:min-h-0 xl:overflow-hidden"
      >
        <article
          id="print-handover-card"
          className="bg-surface-container-high border border-outline-variant rounded-md p-3 flex flex-col gap-2 shrink-0"
        >
          <header className="flex items-start justify-between gap-2 border-b border-outline-variant pb-2">
            <div className="min-w-0">
              <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant block">
                Nearest Compatible Facility
                {activeTriage?.incidentOrigin
                  ? ` · Origin: ${activeTriage.incidentOrigin.shortLabel}`
                  : isRunning && livePreview?.incidentArea
                  ? ` · Origin: ${livePreview.incidentArea}`
                  : ''}
              </span>
              <h2 className="font-headline text-[20px] leading-[24px] font-bold tracking-tight text-on-surface mt-0.5 truncate">
                {isInvalid
                  ? 'No Action Taken'
                  : activeTriage?.assignedHospital
                  ? `${activeTriage.assignedHospital.name} (${activeTriage.assignedHospital.area})`
                  : isRunning
                  ? 'Calculating Near-to-Far Matrix...'
                  : activeTriage
                  ? 'No Compatible Bed Available'
                  : 'Awaiting "Run Dispatch"'}
              </h2>
              <p
                className={`font-mono text-[11.5px] leading-[15px] font-medium mt-0.5 tabular-nums truncate ${
                  isInvalid || !activeTriage ? 'text-on-surface-variant' : 'text-stable'
                }`}
              >
                {activeTriage?.bedNote ??
                  (isRunning
                    ? 'Ranking Mumbai hospitals by distance from caller origin...'
                    : 'Click "Run Dispatch" to match nearest compatible hospital.')}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant block">
                ETA
              </span>
              <span className="font-headline text-[24px] leading-[28px] font-bold tracking-tight text-on-surface tabular-nums">
                {assignedEta !== null ? `${assignedEta} min` : '--'}
              </span>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-2">
            <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5">
              <span className="font-label text-[10.5px] leading-[13px] font-semibold text-on-surface-variant block">
                Unit ID
              </span>
              <span className="font-mono text-[13.5px] leading-[18px] font-semibold text-on-surface tabular-nums">
                {activeTriage?.ambulanceId ?? '--'}
              </span>
            </div>
            <div className="bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5">
              <span className="font-label text-[10.5px] leading-[13px] font-semibold text-on-surface-variant block">
                Unit Tier
              </span>
              <span className="font-mono text-[13.5px] leading-[18px] font-semibold text-on-surface tabular-nums">
                {activeTriage?.ambulanceTier ?? '--'}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              Required ER Preparation
            </span>
            {!activeTriage ? (
              <span className="font-mono text-[11.5px] leading-[15px] text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm px-2 py-1">
                {isRunning
                  ? 'Evaluating ER preparation requirements...'
                  : 'Awaiting "Run Dispatch"...'}
              </span>
            ) : activeTriage.requiredPrep.length === 0 ? (
              <span className="font-mono text-[11.5px] leading-[15px] text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm px-2 py-1">
                None — Non-emergency / invalid intake cleared without dispatch.
              </span>
            ) : (
              <div className="flex flex-wrap gap-1">
                {activeTriage.requiredPrep.map((prep) => (
                  <span
                    key={prep}
                    className="font-mono text-[11px] leading-[15px] font-medium px-1.5 py-0.5 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant"
                  >
                    {prep}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant">
              Caller Transcript (Verification)
            </span>
            <blockquote className="font-mono text-[11.5px] leading-[16px] font-medium text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5 line-clamp-2">
              &ldquo;{activeTriage?.rawTranscript ?? transcript}&rdquo;
            </blockquote>
          </div>

          <footer className="pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex flex-col">
              <span className="font-mono text-[11px] leading-[15px] font-medium text-outline tabular-nums">
                {activeTriage
                  ? isInvalid
                    ? `Logged: ${activeTriage.timestamp}`
                    : `Dispatched: ${activeTriage.timestamp}`
                  : 'Live AI Intake'}
              </span>
              {activeTriage?.erPrepSentAt && (
                <span className="font-mono text-[11px] leading-[15px] font-semibold text-stable tabular-nums">
                  ER Prep Sent · {activeTriage.erPrepSentAt}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!canDownloadReport}
                onClick={() => activeTriage && downloadPatientOverviewReport(activeTriage)}
                title="Download clean symptom-only Patient Overview Report"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] xl:min-h-0 rounded-sm border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap ${
                  !canDownloadReport
                    ? 'bg-surface-container text-on-surface-variant border-outline-variant opacity-50 cursor-not-allowed'
                    : 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container-highest cursor-pointer'
                }`}
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-label text-[12px] leading-[16px] font-semibold">
                  Download Report
                </span>
              </button>

              <button
                type="button"
                disabled={!canSendErPrep}
                onClick={() => activeTriage && onSendErPrepOverview(activeTriage.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] xl:min-h-0 rounded-sm border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap ${
                  !canSendErPrep
                    ? 'bg-surface-container text-on-surface-variant border-outline-variant opacity-50 cursor-not-allowed'
                    : activeTriage?.erPrepSentAt
                    ? 'bg-stable-container text-on-stable-container border-stable hover:opacity-90 cursor-pointer'
                    : 'bg-primary-container text-on-primary-container border-primary-container hover:opacity-90 cursor-pointer'
                }`}
              >
                {activeTriage?.erPrepSentAt ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Send className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="font-label text-[12px] leading-[16px] font-semibold">
                  {activeTriage?.erPrepSentAt ? 'Resend ER Prep' : 'Send ER Prep Overview'}
                </span>
              </button>
            </div>
          </footer>
        </article>

        {/* Bypassed Facilities */}
        <section
          id="bypass-section"
          aria-labelledby="heading-bypass"
          className="no-print bg-surface-container border border-outline-variant rounded-md p-3 flex flex-col gap-1.5 xl:flex-1 xl:min-h-0 xl:overflow-hidden"
        >
          <header className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <ArrowUpRight className="w-4 h-4 text-urgent" strokeWidth={1.75} aria-hidden="true" />
              <h3 id="heading-bypass" className="font-title text-[14px] leading-[18px] font-semibold text-on-surface">
                Bypassed Closer Facilities
              </h3>
            </div>
            <span className="font-mono text-[11px] leading-[14px] font-medium px-2 py-0.5 rounded-sm border border-outline-variant bg-surface-container-low text-on-surface-variant tabular-nums">
              {activeTriage ? `${activeTriage.bypassedHospitals.length} skipped` : '--'}
            </span>
          </header>

          <ul className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
            {!activeTriage ? (
              <li className="bg-surface-container-low border border-outline-variant rounded-sm p-2 text-[12px] leading-[16px] text-on-surface-variant">
                {isRunning
                  ? 'Evaluating nearest-to-farthest hospital compatibility matrix...'
                  : 'Awaiting "Run Dispatch" to evaluate near-to-far hospital matrix.'}
              </li>
            ) : isInvalid ? (
              <li className="bg-surface-container-low border border-outline-variant rounded-sm p-2 text-[12px] leading-[16px] text-on-surface-variant">
                Routing bypassed — query classified as non-emergency / inappropriate.
              </li>
            ) : activeTriage.bypassedHospitals.length === 0 ? (
              <li className="bg-surface-container-low border border-outline-variant rounded-sm p-2 text-[12px] leading-[16px] text-stable">
                Nearest compatible facility assigned ({assignedEta ?? '--'} min from{' '}
                {activeTriage.incidentOrigin?.shortLabel ?? 'Origin'}).
              </li>
            ) : (
              activeTriage.bypassedHospitals.map((b) => (
                <li
                  key={b.hospitalId}
                  className="bg-surface-container-low border border-outline-variant rounded-sm p-2 flex items-start gap-2"
                >
                  <Ban className="w-3.5 h-3.5 text-critical shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                  <div className="text-[12px] leading-[16px]">
                    <span className="font-semibold text-on-surface tabular-nums">
                      {b.name} ({b.etaMins} min)
                    </span>
                    <span className="text-on-critical-container block">Bypassed: {b.reason}</span>
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
      </section>
    </section>
  );
}
