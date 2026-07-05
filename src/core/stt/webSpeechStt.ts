import type { SttEngine } from './types.ts';

type AnySpeechRecognition = {
  new (): {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((e: unknown) => void) | null;
    onerror: ((e: unknown) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
  };
};

function getCtor(): AnySpeechRecognition | null {
  const w = globalThis as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as AnySpeechRecognition | null;
}

/**
 * Browser-native STT fallback (zero download). Note: Chrome may send audio to
 * Google's servers — labelled accordingly in Settings.
 */
export class WebSpeechStt implements SttEngine {
  ready = false;
  private rec: InstanceType<AnySpeechRecognition> | null = null;
  private stopping = false;

  async init(): Promise<void> {
    if (!getCtor()) {
      throw new Error('SpeechRecognition is not supported in this browser — use the Whisper engine instead.');
    }
    this.ready = true;
  }

  async start(
    onUtterance: (text: string) => void,
    onPartial?: (text: string) => void,
  ): Promise<void> {
    const Ctor = getCtor();
    if (!Ctor) throw new Error('SpeechRecognition not supported');
    this.stopping = false;
    const rec = new Ctor();
    this.rec = rec;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = typeof navigator !== 'undefined' ? navigator.language : 'en-US';
    rec.onresult = (e: unknown) => {
      const ev = e as { resultIndex: number; results: { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } } };
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) {
          const text = r[0].transcript.trim();
          if (text) onUtterance(text);
        } else {
          interim += r[0].transcript;
        }
      }
      if (interim) onPartial?.(interim.trim());
    };
    rec.onerror = (e: unknown) => {
      const err = e as { error?: string };
      if (err.error && err.error !== 'no-speech' && err.error !== 'aborted') {
        console.error('SpeechRecognition error', err.error);
      }
    };
    // Chrome stops recognition after short silences; restart until told to stop.
    rec.onend = () => {
      if (!this.stopping) {
        try {
          rec.start();
        } catch {
          /* already started */
        }
      }
    };
    rec.start();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.rec?.stop();
  }

  async destroy(): Promise<void> {
    this.stopping = true;
    this.rec?.abort();
    this.rec = null;
  }
}
