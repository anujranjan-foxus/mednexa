import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Circle,
  ClipboardList,
  MessageSquare,
  Mic,
  Phone,
  Send,
  ShieldAlert,
  Square,
  Stethoscope,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DEMO_PRESETS } from '../data/pranaData';
import type { TriageResult } from '../types/triage';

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
  activeTriage: TriageResult;
  pipelineStep: number;
  pipelineStatus: 'READY' | 'RUNNING' | 'DISPATCHED';
  onRunTriage: (transcript: string) => void;
  onSendErPrepOverview: (triageId: string) => void;
}

const PIPELINE_LABELS = [
  '1. Clinical Red Flag Extraction',
  '2. NHM Protocol Classification',
  '3. Hospital Bed Matrix Lookup',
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
    const clean = addition.trim();
    if (!clean) return;
    const prev = transcriptRef.current.trim();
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
        setInterimText(interimChunk.trim());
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

  const isInvalid = activeTriage.severity === 'INVALID';
  const canSendErPrep = Boolean(activeTriage.assignedHospital) && !isInvalid;

  const severityBadgeClass =
    activeTriage.severity === 'CRITICAL'
      ? 'bg-critical-container text-on-critical-container border-critical'
      : activeTriage.severity === 'URGENT'
      ? 'bg-urgent-container text-on-urgent-container border-urgent'
      : activeTriage.severity === 'INVALID'
      ? 'bg-surface-container-low text-on-surface border-outline'
      : 'bg-stable-container text-on-stable-container border-stable';

  const flagBadgeClass =
    activeTriage.severity === 'CRITICAL'
      ? 'bg-critical-container text-on-critical-container border-critical/40'
      : activeTriage.severity === 'URGENT'
      ? 'bg-urgent-container text-on-urgent-container border-urgent/40'
      : activeTriage.severity === 'INVALID'
      ? 'bg-surface-container-low text-on-surface-variant border-outline-variant'
      : 'bg-stable-container text-on-stable-container border-stable/40';

  const isRunning = pipelineStatus === 'RUNNING';

  return (
    <section
      role="tabpanel"
      id="panel-dispatch"
      aria-labelledby="tab-dispatch"
      tabIndex={0}
      className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch"
    >
      {/* LEFT COLUMN: EMERGENCY CALL INTAKE */}
      <section
        id="col-intake"
        aria-labelledby="heading-intake"
        className="no-print lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-3"
      >
        <header className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="heading-intake" className="font-headline text-[19px] leading-[24px] font-bold text-on-surface">
              Emergency Call Intake
            </h2>
          </div>

          <button
            type="button"
            aria-pressed={isListening}
            disabled={isTranscribing}
            onClick={handleMicToggle}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-sm border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap cursor-pointer ${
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
            className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 flex flex-col gap-1.5"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[12px] leading-[16px] text-on-surface-variant">
                {micStatusMsg || 'Ready'}
              </span>
              <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label="Speech language">
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('en-IN')}
                  className={`px-2 py-0.5 rounded-sm font-mono text-[11px] font-semibold border cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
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
                  className={`px-2 py-0.5 rounded-sm font-mono text-[11px] font-semibold border cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface ${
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
              <div className="w-full h-1.5 bg-surface-container-highest overflow-hidden" aria-hidden="true">
                <div
                  className="h-full bg-on-surface transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, audioLevel / 100)})` }}
                />
              </div>
            )}

            {interimText && (
              <p className="font-body text-[12px] leading-[17px] text-on-surface italic">
                &ldquo;{interimText}...&rdquo;
              </p>
            )}
          </div>
        )}

        {/* 3 Reference Scenarios */}
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
            Reference Scenarios (Mumbai 108)
          </span>
          <div className="flex flex-col gap-1.5">
            {DEMO_PRESETS.map((preset) => {
              const isSelected = transcript.trim() === preset.transcript.trim();
              const tagClass =
                preset.key === 'cardiac'
                  ? 'text-on-critical-container bg-critical-container border-critical/40'
                  : preset.key === 'burn'
                  ? 'text-on-urgent-container bg-urgent-container border-urgent/40'
                  : 'text-on-stable-container bg-stable-container border-stable/40';

              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onChangeTranscript(preset.transcript)}
                  className={`text-left px-3 py-2.5 rounded-sm bg-surface-container-low border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'border-on-surface bg-surface-container-highest'
                      : 'border-outline-variant hover:border-outline'
                  }`}
                >
                  <span className="font-label text-[13px] leading-[18px] font-semibold text-on-surface">
                    {preset.label}
                  </span>
                  <span
                    className={`font-mono text-[11px] leading-[14px] font-semibold border px-2 py-0.5 rounded-sm shrink-0 tabular-nums ${tagClass}`}
                  >
                    {preset.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Editable Transcript */}
        <div className="flex-1 flex flex-col gap-1.5 min-h-[135px]">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="transcript-input"
              className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant"
            >
              Caller Transcript (English / Hindi / Hinglish)
            </label>
            {transcript.trim().length > 0 && (
              <button
                type="button"
                onClick={() => onChangeTranscript('')}
                className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface rounded-sm px-1.5 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="transcript-input"
            rows={4}
            value={transcript}
            onChange={(e) => onChangeTranscript(e.target.value)}
            placeholder="Record via Live Mic, select a reference scenario, or enter caller transcript."
            className="flex-1 w-full min-h-[115px] rounded-sm bg-surface-container-lowest border border-outline-variant text-on-surface font-body text-[14px] leading-[21px] p-3 focus:border-on-surface focus:outline-none resize-none"
          />
        </div>

        {/* Primary Dispatch Action */}
        <button
          type="button"
          disabled={isRunning || !transcript.trim()}
          onClick={() => onRunTriage(transcript.trim())}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-sm bg-primary-container text-on-primary-container hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface cursor-pointer"
        >
          <Stethoscope className="w-4.5 h-4.5" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-label text-[14px] leading-[20px] font-semibold">
            {isRunning ? 'Processing Triage & Bed Allocation...' : 'Run Triage & Dispatch'}
          </span>
        </button>

        {/* 4-Step Pipeline Status */}
        <div
          className="bg-surface-container-low border border-outline-variant rounded-sm p-3 flex flex-col gap-1.5"
          aria-live="polite"
        >
          <div className="flex items-center justify-between">
            <span className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
              Dispatch Pipeline
            </span>
            <span
              className={`font-mono text-[12px] leading-[16px] font-semibold tabular-nums ${
                pipelineStatus === 'RUNNING' ? 'text-urgent' : 'text-stable'
              }`}
            >
              {pipelineStatus}
            </span>
          </div>
          <ol className="grid grid-cols-1 gap-1">
            {PIPELINE_LABELS.map((label, idx) => {
              const stepNum = idx + 1;
              const isDone = pipelineStatus !== 'RUNNING' || pipelineStep >= stepNum;
              return (
                <li
                  key={label}
                  className="flex items-center gap-2 text-[13px] leading-[18px] text-on-surface tabular-nums"
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-stable shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-outline shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* MIDDLE COLUMN: CLINICAL TRIAGE ASSESSMENT */}
      <section
        id="col-triage"
        aria-labelledby="heading-triage"
        className="no-print lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-3"
      >
        <header className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="heading-triage" className="font-headline text-[19px] leading-[24px] font-bold text-on-surface">
              Clinical Triage Assessment
            </h2>
          </div>
          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border shrink-0 ${severityBadgeClass}`}
          >
            {activeTriage.severity === 'CRITICAL' ? (
              <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : activeTriage.severity === 'URGENT' ? (
              <AlertTriangle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : activeTriage.severity === 'INVALID' ? (
              <Ban className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="font-label text-[12px] leading-[16px] font-semibold">
              {isInvalid ? 'NON-EMERGENCY' : activeTriage.severity}
            </span>
          </span>
        </header>

        {/* NHM Guardrail / Screening Notice */}
        <div className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 flex items-start gap-2">
          {isInvalid ? (
            <Ban className="w-4 h-4 text-on-surface shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-urgent shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          <p className="font-body text-[12px] leading-[17px] text-on-surface-variant">
            {isInvalid
              ? 'Call intake screening rejected dispatch. No ambulance deployed and no hospital bed locked.'
              : 'NHM protocol decision support only. Receiving physician verification required prior to clinical intervention.'}
          </p>
        </div>

        {/* Key Triage Metrics */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-surface-container-low border border-outline-variant rounded-sm p-3 flex flex-col gap-1">
            <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant">
              Unit Tier
            </span>
            <span className="font-mono text-[15px] leading-[20px] font-semibold text-on-surface tabular-nums">
              {activeTriage.ambulanceTier}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-sm p-3 flex flex-col gap-1">
            <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant">
              Required Specialty
            </span>
            <span className="font-body text-[14px] leading-[19px] text-on-surface font-semibold">
              {activeTriage.requiredUnit}
            </span>
          </div>
        </div>

        {activeTriage.conditionCategory && (
          <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2 flex items-center justify-between gap-2">
            <span className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
              Protocol Classification
            </span>
            <span className="font-mono text-[12px] leading-[16px] font-semibold text-on-surface text-right">
              {activeTriage.conditionCategory}
            </span>
          </div>
        )}

        {/* Clinical Summary & Red Flags */}
        <div className="flex-1 flex flex-col gap-2">
          <h3 className="font-label text-[12px] leading-[16px] font-semibold text-on-surface-variant">
            {isInvalid ? 'Intake Screening Disposition' : 'Clinical Summary & Red Flags'}
          </h3>
          <p className="flex-1 font-body text-[14px] leading-[22px] text-on-surface bg-surface-container-low border border-outline-variant rounded-sm p-3">
            {activeTriage.patientSummary}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {activeTriage.redFlags.map((flag) => (
              <span
                key={flag}
                className={`font-mono text-[12px] leading-[16px] font-medium px-2 py-1 rounded-sm border ${flagBadgeClass}`}
              >
                {flag}
              </span>
            ))}
          </div>
        </div>

        {/* Dispatcher Follow-Up & Clinical Advisory Prompts */}
        <div className="bg-secondary-container border border-outline-variant rounded-sm p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-on-surface-variant" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="font-title text-[13px] leading-[18px] font-semibold text-on-secondary-container">
                Dispatcher Follow-Up &amp; Clinical Advisory
              </h3>
            </div>
            <span className="font-mono text-[11px] leading-[14px] text-on-surface-variant tabular-nums">
              {activeTriage.copilotQuestions.length} prompts
            </span>
          </div>
          <ul className="flex flex-col gap-1.5 list-disc pl-4 text-[13px] leading-[19px] text-on-secondary-container">
            {activeTriage.copilotQuestions.map((q) => {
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
            })}
          </ul>
        </div>
      </section>

      {/* RIGHT COLUMN: COMPATIBILITY ROUTING & ER PREP OVERVIEW */}
      <section
        id="col-routing"
        aria-label="Hospital compatibility routing and ER prep overview"
        className="lg:col-span-4 flex flex-col gap-3"
      >
        <article
          id="print-handover-card"
          className="bg-surface-container-high border border-outline-variant rounded-md p-3.5 flex flex-col gap-2.5"
        >
          <header className="flex items-start justify-between gap-2 border-b border-outline-variant pb-2.5">
            <div>
              <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant">
                Assigned Facility &amp; Bed Allocation
              </span>
              <h2 className="font-headline text-[22px] leading-[27px] font-bold tracking-tight text-on-surface mt-0.5">
                {isInvalid
                  ? 'No Dispatch Authorized'
                  : activeTriage.assignedHospital
                  ? `${activeTriage.assignedHospital.name} (${activeTriage.assignedHospital.area})`
                  : 'No Compatible Bed Available'}
              </h2>
              <p
                className={`font-mono text-[12px] leading-[16px] font-medium mt-1 tabular-nums ${
                  isInvalid ? 'text-on-surface-variant' : 'text-stable'
                }`}
              >
                {activeTriage.bedNote}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant block">
                ETA
              </span>
              <span className="font-headline text-[26px] leading-[30px] font-bold tracking-tight text-on-surface tabular-nums">
                {activeTriage.assignedHospital ? `${activeTriage.assignedHospital.ETA_From_Powai} min` : '--'}
              </span>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
              <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant block">
                Unit ID
              </span>
              <span className="font-mono text-[14px] leading-[19px] font-semibold text-on-surface tabular-nums">
                {activeTriage.ambulanceId}
              </span>
            </div>
            <div className="bg-surface-container-low border border-outline-variant rounded-sm px-3 py-2">
              <span className="font-label text-[11px] leading-[14px] font-semibold text-on-surface-variant block">
                Unit Tier
              </span>
              <span className="font-mono text-[14px] leading-[19px] font-semibold text-on-surface tabular-nums">
                {activeTriage.ambulanceTier}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant">
              Required ER Preparation
            </span>
            {activeTriage.requiredPrep.length === 0 ? (
              <span className="font-mono text-[12px] leading-[16px] text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm px-2.5 py-1.5">
                None — Non-emergency / invalid intake cleared without dispatch.
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeTriage.requiredPrep.map((prep) => (
                  <span
                    key={prep}
                    className="font-mono text-[12px] leading-[16px] font-medium px-2 py-1 rounded-sm bg-surface-container-low text-on-surface border border-outline-variant"
                  >
                    {prep}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <span className="font-label text-[12px] leading-[15px] font-semibold text-on-surface-variant">
              Caller Transcript (Verification)
            </span>
            <blockquote className="font-mono text-[12px] leading-[18px] font-medium text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-sm p-2.5 line-clamp-4">
              &ldquo;{activeTriage.rawTranscript}&rdquo;
            </blockquote>
          </div>

          <footer className="pt-2.5 border-t border-outline-variant flex items-center justify-between gap-2 no-print">
            <div className="flex flex-col">
              <span className="font-mono text-[12px] leading-[16px] font-medium text-outline tabular-nums">
                {isInvalid ? `Logged: ${activeTriage.timestamp}` : `Dispatched: ${activeTriage.timestamp}`}
              </span>
              {activeTriage.erPrepSentAt && (
                <span className="font-mono text-[12px] leading-[16px] font-semibold text-stable tabular-nums">
                  ER Prep Sent · {activeTriage.erPrepSentAt}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!canSendErPrep}
              onClick={() => onSendErPrepOverview(activeTriage.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-sm border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap ${
                !canSendErPrep
                  ? 'bg-surface-container text-on-surface-variant border-outline-variant opacity-50 cursor-not-allowed'
                  : activeTriage.erPrepSentAt
                  ? 'bg-stable-container text-on-stable-container border-stable hover:opacity-90 cursor-pointer'
                  : 'bg-primary-container text-on-primary-container border-primary-container hover:opacity-90 cursor-pointer'
              }`}
            >
              {activeTriage.erPrepSentAt ? (
                <Check className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span className="font-label text-[13px] leading-[18px] font-semibold">
                {activeTriage.erPrepSentAt ? 'Resend ER Prep' : 'Send ER Prep Overview'}
              </span>
            </button>
          </footer>
        </article>

        {/* Bypassed Facilities */}
        <section
          id="bypass-section"
          aria-labelledby="heading-bypass"
          className="no-print bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-2 flex-1"
        >
          <header className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ArrowUpRight className="w-4 h-4 text-urgent" strokeWidth={1.75} aria-hidden="true" />
              <h3 id="heading-bypass" className="font-title text-[15px] leading-[20px] font-semibold text-on-surface">
                Bypassed Closer Facilities
              </h3>
            </div>
            <span className="font-mono text-[12px] leading-[16px] font-medium px-2 py-0.5 rounded-sm border border-outline-variant bg-surface-container-low text-on-surface-variant tabular-nums">
              {activeTriage.bypassedHospitals.length} skipped
            </span>
          </header>

          <ul className="flex flex-col gap-2 flex-1 justify-start">
            {isInvalid ? (
              <li className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 text-[13px] leading-[18px] text-on-surface-variant">
                Routing bypassed — query classified as non-emergency / inappropriate.
              </li>
            ) : activeTriage.bypassedHospitals.length === 0 ? (
              <li className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 text-[13px] leading-[18px] text-stable">
                Nearest compatible facility assigned.
              </li>
            ) : (
              activeTriage.bypassedHospitals.map((b) => (
                <li
                  key={b.hospitalId}
                  className="bg-surface-container-low border border-outline-variant rounded-sm p-2.5 flex items-start gap-2"
                >
                  <Ban className="w-4 h-4 text-critical shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                  <div className="text-[13px] leading-[18px]">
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
