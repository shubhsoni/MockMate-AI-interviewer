import type { SttEngine } from './types.ts';

type Transcriber = (
  audio: Float32Array,
  opts?: Record<string, unknown>,
) => Promise<{ text?: string } | { text?: string }[]>;

interface MicVadLike {
  start(): void;
  pause(): void;
  destroy(): void;
}

/**
 * Fully local, open-source STT:
 * - Silero VAD (@ricky0123/vad-web) segments speech from the microphone.
 * - Whisper (onnx-community, via transformers.js) transcribes each segment,
 *   on WebGPU when available, WASM otherwise.
 * Both libraries are dynamically imported so they never bloat the initial bundle.
 * VAD assets are served from /vad/ (copied from node_modules at build time — no CDN).
 */
export class WhisperStt implements SttEngine {
  ready = false;
  private modelSize: 'base' | 'small';
  private transcriber: Transcriber | null = null;
  private vad: MicVadLike | null = null;
  private onUtterance: ((text: string) => void) | null = null;
  private busy = Promise.resolve();

  constructor(modelSize: 'base' | 'small' = 'base') {
    this.modelSize = modelSize;
  }

  async init(onProgress?: (pct: number, label: string) => void): Promise<void> {
    if (this.ready) return;
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const device = hasWebGpu ? 'webgpu' : 'wasm';
    this.transcriber = (await pipeline(
      'automatic-speech-recognition',
      `onnx-community/whisper-${this.modelSize}`,
      {
        device,
        dtype: hasWebGpu
          ? { encoder_model: 'fp32', decoder_model_merged: 'q4' }
          : 'q8',
        progress_callback: (info: unknown) => {
          const p = info as { status?: string; progress?: number; file?: string };
          if (p.status === 'progress' && typeof p.progress === 'number') {
            onProgress?.(Math.round(p.progress), p.file ?? 'model');
          }
        },
      },
    )) as unknown as Transcriber;
    this.ready = true;
  }

  async start(onUtterance: (text: string) => void): Promise<void> {
    if (!this.ready || !this.transcriber) throw new Error('WhisperStt not initialized');
    this.onUtterance = onUtterance;
    if (!this.vad) {
      const { MicVAD } = await import('@ricky0123/vad-web');
      this.vad = (await MicVAD.new({
        baseAssetPath: '/vad/',
        onnxWASMBasePath: '/vad/',
        onSpeechEnd: (audio: Float32Array) => {
          // Serialize transcriptions so segments come out in order.
          this.busy = this.busy.then(async () => {
            try {
              const out = await this.transcriber!(audio, { language: 'english', task: 'transcribe' });
              const text = (Array.isArray(out) ? out[0]?.text : out.text)?.trim() ?? '';
              if (text) this.onUtterance?.(text);
            } catch (e) {
              console.error('Whisper transcription failed', e);
            }
          });
        },
      })) as unknown as MicVadLike;
    }
    this.vad.start();
  }

  async stop(): Promise<void> {
    this.vad?.pause();
    this.onUtterance = null;
    await this.busy; // let an in-flight segment finish
  }

  async destroy(): Promise<void> {
    await this.stop();
    this.vad?.destroy();
    this.vad = null;
  }
}
