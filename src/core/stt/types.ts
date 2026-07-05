export interface SttEngine {
  /** Load/warm the model. onProgress reports 0-100 with a label (e.g. file being downloaded). */
  init(onProgress?: (pct: number, label: string) => void): Promise<void>;
  /** Begin capturing microphone audio. Utterances are final segments; partials are interim. */
  start(
    onUtterance: (text: string) => void,
    onPartial?: (text: string) => void,
  ): Promise<void>;
  /** Pause capturing (idempotent, reusable via start again). */
  stop(): Promise<void>;
  /** Release the microphone and all resources. */
  destroy(): Promise<void>;
  readonly ready: boolean;
}
