export interface TtsEngine {
  speak(text: string): Promise<void>;
  cancel(): void;
}

export function listVoices(): { id: string; name: string }[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis.getVoices().map((v) => ({
    id: v.voiceURI,
    name: `${v.name} (${v.lang})`,
  }));
}

/**
 * Built-in browser TTS — on macOS this uses local system voices (no network).
 * Long texts are chunked by sentence to work around Chrome's utterance cutoff.
 */
export class WebSpeechTts implements TtsEngine {
  private voiceUri: string;
  private rate: number;
  private cancelled = false;

  constructor(voiceUri = '', rate = 1) {
    this.voiceUri = voiceUri;
    this.rate = rate;
  }

  speak(text: string): Promise<void> {
    if (typeof speechSynthesis === 'undefined') return Promise.resolve();
    this.cancelled = false;
    speechSynthesis.cancel();
    const chunks = text.split(/(?<=[.!?])\s+/).filter((c) => c.trim());
    if (chunks.length === 0) return Promise.resolve();
    const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === this.voiceUri) ?? null;
    return new Promise((resolve) => {
      let remaining = chunks.length;
      const finishOne = () => {
        remaining -= 1;
        if (remaining <= 0 || this.cancelled) resolve();
      };
      for (const chunk of chunks) {
        const u = new SpeechSynthesisUtterance(chunk);
        if (voice) u.voice = voice;
        u.rate = this.rate;
        u.onend = finishOne;
        u.onerror = finishOne;
        speechSynthesis.speak(u);
      }
    });
  }

  cancel(): void {
    this.cancelled = true;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }
}
