import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle, Check, Loader2, Mic, Send, StopCircle, Volume2,
} from 'lucide-react';
import type { InterviewConfig } from '../types.ts';
import { useSettings } from '../hooks/useSettings.tsx';
import { useInterview } from '../hooks/useInterview.ts';
import { InterviewEngine } from '../core/interview/engine.ts';
import { createProvider } from '../core/providers/factory.ts';
import type { MessagePart } from '../core/providers/types.ts';
import { createStt } from '../core/stt/factory.ts';
import type { SttEngine } from '../core/stt/types.ts';
import { WebSpeechTts } from '../core/tts/webSpeechTts.ts';
import { FrameCapture } from '../core/vision/frameCapture.ts';
import PlanReview from './PlanReview.tsx';
import TranscriptPanel from './TranscriptPanel.tsx';
import CoachChip from './CoachChip.tsx';
import VideoPanel from './VideoPanel.tsx';
import ReviewScreen from './ReviewScreen.tsx';

interface Props {
  config: InterviewConfig;
  onExit: () => void;
}

export default function InterviewScreen({ config, onExit }: Props) {
  const { settings } = useSettings();
  const [engine, setEngine] = useState<InterviewEngine | null>(null);
  const [sttProgress, setSttProgress] = useState<{ pct: number; label: string } | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [downgraded, setDowngraded] = useState(false);
  const [visionSupported, setVisionSupported] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [input, setInput] = useState('');
  const captureRef = useRef<FrameCapture | null>(null);
  const sttRef = useRef<SttEngine | null>(null);
  const snap = useInterview(engine);

  useEffect(() => {
    let cancelled = false;
    let eng: InterviewEngine | null = null;

    (async () => {
      try {
        const provider = createProvider(settings);
        const model = settings.models[settings.provider];
        let stt: SttEngine | null = null;
        let tts: WebSpeechTts | null = null;
        let getFrames: (() => Promise<MessagePart[]>) | null = null;

        if (config.mode !== 'text') {
          stt = createStt(settings);
          await stt.init((pct, label) => {
            if (!cancelled) setSttProgress({ pct, label });
          });
          sttRef.current = stt;
          if (cancelled) return;
          setSttProgress(null);
          if (settings.ttsEnabled) tts = new WebSpeechTts(settings.ttsVoice, settings.ttsRate);
        }

        if (config.mode === 'video') {
          const capture = new FrameCapture();
          try {
            await capture.initCamera();
            captureRef.current = capture;
            const vision = await provider.supportsVision(model);
            if (vision === false) {
              setVisionSupported(false);
            } else {
              getFrames = () => capture.getFrames();
            }
          } catch {
            setDowngraded(true); // camera denied → continue in audio mode
          }
        }

        if (cancelled) return;
        eng = new InterviewEngine({
          provider,
          model,
          stt,
          tts,
          getFrames,
          silenceTimeoutSec: settings.silenceTimeoutSec,
        });
        setEngine(eng);
        await eng.generatePlan(config);
      } catch (e) {
        if (!cancelled) setInitError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      eng?.dispose();
      void sttRef.current?.destroy();
      captureRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleShare = async () => {
    const capture = captureRef.current;
    if (!capture) return;
    if (screenSharing) {
      capture.stopScreenShare();
      setScreenSharing(false);
    } else {
      try {
        await capture.startScreenShare(() => setScreenSharing(false));
        setScreenSharing(true);
      } catch {
        /* user cancelled the picker */
      }
    }
  };

  const sendText = () => {
    if (!engine || !input.trim()) return;
    engine.addAnswerText(input.trim());
    setInput('');
    if (config.mode === 'text') engine.finishAnswer();
  };

  const endInterview = () => void engine?.endInterview();

  // ---- render states --------------------------------------------------------

  if (initError) {
    return (
      <Centered>
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-white mb-2">Could not start the interview</h2>
        <p className="text-slate-300 text-sm mb-6 break-words">{initError}</p>
        <button onClick={onExit} className="px-5 py-2.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-white text-sm">
          Back to setup
        </button>
      </Centered>
    );
  }

  if (sttProgress) {
    return (
      <Centered>
        <Loader2 className="w-8 h-8 animate-spin text-blue-500 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-white mb-2">Preparing speech recognition</h2>
        <p className="text-slate-400 text-sm mb-4">
          Downloading the Whisper model (one time, cached in your browser).
        </p>
        <div className="w-64 mx-auto bg-slate-800 rounded-full h-2 overflow-hidden">
          <div className="bg-blue-500 h-full transition-all" style={{ width: `${sttProgress.pct}%` }} />
        </div>
        <p className="text-slate-500 text-xs mt-2 truncate">{sttProgress.label} — {sttProgress.pct}%</p>
      </Centered>
    );
  }

  if (!snap || snap.phase === 'idle' || snap.phase === 'generating_plan') {
    return (
      <Centered>
        <Loader2 className="w-8 h-8 animate-spin text-blue-500 mx-auto mb-4" />
        <p className="text-slate-300">Generating your interview plan…</p>
      </Centered>
    );
  }

  if (snap.phase === 'error') {
    return (
      <Centered>
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-white mb-2">Something went wrong</h2>
        <p className="text-slate-300 text-sm mb-6 break-words">{snap.error}</p>
        <button onClick={onExit} className="px-5 py-2.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-white text-sm">
          Back to setup
        </button>
      </Centered>
    );
  }

  if (snap.phase === 'review_plan') {
    return (
      <PlanReview
        plan={snap.plan}
        onChange={(p) => engine?.setPlan(p)}
        onStart={() => void engine?.start()}
      />
    );
  }

  if (snap.phase === 'generating_feedback' || snap.phase === 'done') {
    return (
      <ReviewScreen
        feedback={snap.feedback}
        generating={snap.phase === 'generating_feedback'}
        error={snap.error}
        transcript={snap.transcript}
        onExit={onExit}
      />
    );
  }

  // Live interview (asking / listening / evaluating)
  const lastQuestion = [...snap.transcript].reverse().find((e) => e.role === 'interviewer');
  const audioMode = config.mode !== 'text' && !downgraded;

  return (
    <div className="h-screen bg-slate-950 flex flex-col p-4 md:p-6 gap-4 max-w-6xl mx-auto w-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-full text-xs text-slate-300">
          <span className={`w-2 h-2 rounded-full ${snap.listening ? 'bg-green-500 animate-pulse' : snap.speaking ? 'bg-blue-500 animate-pulse' : 'bg-yellow-500'}`} />
          {snap.speaking ? 'Interviewer speaking' : snap.listening ? 'Listening' : 'Thinking…'}
          <span className="text-slate-600">|</span>
          Question {Math.min(snap.currentIndex + 1, snap.plan.length)} of {snap.plan.length}
        </div>
        {downgraded && (
          <span className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded-full">
            camera unavailable — continuing with audio only
          </span>
        )}
        <button
          onClick={endInterview}
          className="flex items-center gap-2 bg-red-500/15 hover:bg-red-500 hover:text-white text-red-400 border border-red-500/40 px-4 py-2 rounded-full text-sm font-semibold transition"
        >
          <StopCircle className="w-4 h-4" /> End Interview
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0">
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          {/* Current question card */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-blue-400 text-xs font-bold uppercase tracking-wider mb-2">
              {snap.speaking ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Mic className="w-4 h-4" />}
              Interviewer
            </div>
            <p className="text-white text-lg leading-relaxed">
              {snap.phase === 'evaluating' ? (
                <span className="text-slate-400 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Considering your answer…
                </span>
              ) : (
                lastQuestion?.text
              )}
            </p>
          </div>

          <CoachChip hint={snap.hint} metrics={snap.lastMetrics} />

          <TranscriptPanel
            transcript={snap.transcript}
            pendingAnswer={snap.pendingAnswer}
            partial={snap.partial}
          />

          {/* Input row */}
          <div className="flex gap-2 items-center">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendText()}
              disabled={snap.phase !== 'listening'}
              placeholder={
                snap.phase !== 'listening'
                  ? 'Wait for the question…'
                  : audioMode
                    ? 'Speak, or type to add to your answer…'
                    : 'Type your answer…'
              }
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-blue-500 disabled:opacity-50"
            />
            <button
              onClick={sendText}
              disabled={snap.phase !== 'listening' || !input.trim()}
              className="p-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 rounded-xl text-white transition"
              title={config.mode === 'text' ? 'Send answer' : 'Add to answer'}
            >
              <Send className="w-4 h-4" />
            </button>
            {audioMode && (
              <button
                onClick={() => engine?.finishAnswer()}
                disabled={snap.phase !== 'listening' || !snap.pendingAnswer.trim()}
                className="flex items-center gap-2 px-4 py-3 bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-40 text-emerald-400 border border-emerald-600/40 rounded-xl text-sm font-medium transition whitespace-nowrap"
              >
                <Check className="w-4 h-4" /> Done answering
              </button>
            )}
          </div>
        </div>

        {config.mode === 'video' && captureRef.current && !downgraded && (
          <VideoPanel
            capture={captureRef.current}
            screenSharing={screenSharing}
            onToggleShare={toggleShare}
            visionSupported={visionSupported}
          />
        )}
      </div>
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center bg-slate-900 border border-slate-700 rounded-2xl p-8">
        {children}
      </div>
    </div>
  );
}
