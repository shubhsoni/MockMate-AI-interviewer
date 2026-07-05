import type {
  AnswerMetrics,
  InterviewConfig,
  PlanQuestion,
  TranscriptEntry,
} from '../../types.ts';
import type { ChatMessage, LLMProvider, MessagePart } from '../providers/types.ts';
import { parsePlan, parseTurn } from './planSchema.ts';
import {
  buildFeedbackMessages,
  buildPlanMessages,
  buildPlanRepairMessages,
  buildTurnMessages,
} from './prompts.ts';
import { computeMetrics } from './metrics.ts';

export type EnginePhase =
  | 'idle'
  | 'generating_plan'
  | 'review_plan'
  | 'asking'
  | 'listening'
  | 'evaluating'
  | 'generating_feedback'
  | 'done'
  | 'error';

/** Minimal engine-facing views of the STT/TTS engines (see core/stt, core/tts). */
export interface SttLike {
  start(onUtterance: (text: string) => void, onPartial?: (text: string) => void): Promise<void>;
  stop(): Promise<void>;
}
export interface TtsLike {
  speak(text: string): Promise<void>;
  cancel(): void;
}

export interface EngineDeps {
  provider: LLMProvider;
  model: string;
  stt?: SttLike | null;
  tts?: TtsLike | null;
  /** Returns image parts (camera / screen frames) to attach to the current answer. */
  getFrames?: (() => Promise<MessagePart[]>) | null;
  silenceTimeoutSec?: number;
  maxFollowUps?: number;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  plan: PlanQuestion[];
  currentIndex: number;
  transcript: TranscriptEntry[];
  /** Live partial transcript from STT (not yet an utterance). */
  partial: string;
  /** Accumulated answer text for the question currently being answered. */
  pendingAnswer: string;
  hint: string | null;
  lastMetrics: AnswerMetrics | null;
  feedback: string | null;
  error: string | null;
  speaking: boolean;
  listening: boolean;
}

const INITIAL: EngineSnapshot = {
  phase: 'idle',
  plan: [],
  currentIndex: 0,
  transcript: [],
  partial: '',
  pendingAnswer: '',
  hint: null,
  lastMetrics: null,
  feedback: null,
  error: null,
  speaking: false,
  listening: false,
};

export class InterviewEngine {
  private deps: EngineDeps;
  private snap: EngineSnapshot = { ...INITIAL };
  private listeners = new Set<(s: EngineSnapshot) => void>();
  private config: InterviewConfig | null = null;
  private abort = new AbortController();
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private followUpsUsed = 0;
  private answerStartedAt = 0;
  private disposed = false;
  private ending = false;
  private idSeq = 0;

  constructor(deps: EngineDeps) {
    this.deps = deps;
  }

  subscribe(fn: (s: EngineSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  getSnapshot(): EngineSnapshot {
    return this.snap;
  }

  private set(patch: Partial<EngineSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn(this.snap);
  }

  private push(role: TranscriptEntry['role'], text: string): void {
    const entry: TranscriptEntry = {
      id: `e${++this.idSeq}`,
      role,
      text,
      timestamp: Date.now(),
    };
    this.set({ transcript: [...this.snap.transcript, entry] });
  }

  private chatOnce(
    messages: ChatMessage[],
    json: boolean,
    onToken?: (t: string) => void,
  ): Promise<string> {
    return this.deps.provider.chat(
      messages,
      { model: this.deps.model, json, signal: this.abort.signal },
      onToken,
    );
  }

  // ---- Phase A: plan generation -------------------------------------------

  async generatePlan(config: InterviewConfig): Promise<void> {
    this.config = config;
    this.set({ phase: 'generating_plan', error: null });
    try {
      const base = buildPlanMessages(config);
      const text = await this.chatOnce(base, true);
      let plan: PlanQuestion[];
      try {
        plan = parsePlan(text);
      } catch {
        const retry = await this.chatOnce(buildPlanRepairMessages(base, text), true);
        plan = parsePlan(retry); // throws to outer catch if still bad
      }
      this.set({ phase: 'review_plan', plan });
    } catch (e) {
      this.fail(e);
    }
  }

  /** Apply user edits from the plan-review screen. */
  setPlan(plan: PlanQuestion[]): void {
    this.set({ plan });
  }

  // ---- Phase B: turn loop ---------------------------------------------------

  async start(): Promise<void> {
    if (this.snap.plan.length === 0 || !this.config) return;
    const first = this.snap.plan[0];
    await this.ask(`Welcome, and thanks for joining — let's get started. ${first.text}`);
  }

  private async ask(text: string): Promise<void> {
    if (this.disposed || this.ending) return;
    this.push('interviewer', text);
    this.set({ phase: 'asking', speaking: Boolean(this.deps.tts) });
    if (this.deps.tts) {
      try {
        await this.deps.tts.speak(text);
      } catch {
        /* TTS failure should never block the interview */
      }
    }
    if (this.disposed || this.ending) return;
    this.set({ speaking: false });
    await this.listen();
  }

  private async listen(): Promise<void> {
    this.set({ phase: 'listening', listening: true, pendingAnswer: '', partial: '' });
    this.answerStartedAt = Date.now();
    if (this.deps.stt) {
      try {
        await this.deps.stt.start(
          (u) => this.addAnswerText(u),
          (p) => this.set({ partial: p }),
        );
      } catch (e) {
        this.fail(e);
      }
    }
    // Text-only mode: nothing to start — we wait for appendTyped/finishAnswer.
  }

  /** Append answer text (from STT utterance or the typed input). */
  addAnswerText(text: string): void {
    if (this.snap.phase !== 'listening' || !text.trim()) return;
    const pendingAnswer = `${this.snap.pendingAnswer} ${text.trim()}`.trim();
    this.set({ pendingAnswer, partial: '' });
    this.resetSilenceTimer();
  }

  private resetSilenceTimer(): void {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    if (!this.deps.stt) return; // auto-advance only when using speech
    const ms = (this.deps.silenceTimeoutSec ?? 2.5) * 1000;
    this.silenceTimer = setTimeout(() => {
      if (this.snap.phase === 'listening' && this.snap.pendingAnswer.trim()) {
        void this.finalizeAnswer();
      }
    }, ms);
  }

  /** "Done answering" — finalize even without the silence timeout. */
  finishAnswer(): void {
    if (this.snap.phase === 'listening') void this.finalizeAnswer();
  }

  private async finalizeAnswer(): Promise<void> {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
    await this.deps.stt?.stop().catch(() => {});
    const answer = this.snap.pendingAnswer.trim() || '(no answer given)';
    const durationSec = (Date.now() - this.answerStartedAt) / 1000;
    this.push('candidate', answer);
    this.set({
      phase: 'evaluating',
      listening: false,
      pendingAnswer: '',
      partial: '',
      lastMetrics: computeMetrics(answer, durationSec),
    });
    try {
      const frames = this.deps.getFrames ? await this.deps.getFrames().catch(() => []) : [];
      const isLast = this.snap.currentIndex >= this.snap.plan.length - 1;
      const canFollowUp = this.followUpsUsed < (this.deps.maxFollowUps ?? 1);
      const messages = buildTurnMessages(this.config!, this.snap.plan, this.snap.transcript, frames, {
        currentIndex: this.snap.currentIndex,
        total: this.snap.plan.length,
        isLast,
        canFollowUp,
      });
      const raw = await this.chatOnce(messages, true);
      if (this.disposed || this.ending) return;
      const turn = parseTurn(raw);
      this.set({ hint: turn.hint });
      if (turn.action === 'follow_up' && canFollowUp) {
        this.followUpsUsed += 1;
        await this.ask(turn.say);
      } else if (!isLast) {
        this.followUpsUsed = 0;
        const next = this.snap.plan[this.snap.currentIndex + 1];
        this.set({ currentIndex: this.snap.currentIndex + 1 });
        await this.ask(`${turn.say} ${next.text}`.trim());
      } else {
        this.push('interviewer', turn.say);
        await this.generateFeedback();
      }
    } catch (e) {
      this.fail(e);
    }
  }

  /** End early from any state; still produces feedback when there is material. */
  async endInterview(): Promise<void> {
    if (this.ending || this.disposed) return;
    this.ending = true;
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    await this.deps.stt?.stop().catch(() => {});
    this.deps.tts?.cancel();
    if (this.snap.pendingAnswer.trim()) {
      this.push('candidate', this.snap.pendingAnswer.trim());
    }
    this.set({ listening: false, speaking: false, pendingAnswer: '', partial: '' });
    const hasAnswer = this.snap.transcript.some((e) => e.role === 'candidate');
    if (hasAnswer) {
      await this.generateFeedback();
    } else {
      this.set({ phase: 'done', feedback: null });
    }
  }

  private async generateFeedback(): Promise<void> {
    this.set({ phase: 'generating_feedback', feedback: '' });
    try {
      const text = await this.chatOnce(
        buildFeedbackMessages(this.config!, this.snap.transcript),
        false,
        (tok) => this.set({ feedback: (this.snap.feedback ?? '') + tok }),
      );
      this.set({ phase: 'done', feedback: text });
    } catch (e) {
      // Keep whatever streamed; surface the error without losing the transcript.
      this.set({
        phase: 'done',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.abort.abort();
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    void this.deps.stt?.stop().catch(() => {});
    this.deps.tts?.cancel();
  }

  private fail(e: unknown): void {
    if (this.disposed) return;
    if (e instanceof DOMException && e.name === 'AbortError') return;
    this.set({ phase: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}
