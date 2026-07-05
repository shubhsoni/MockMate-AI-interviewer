import type { InterviewMode } from '../types.ts';
import type { ProviderId } from './providers/types.ts';

export interface AppSettings {
  provider: ProviderId;
  ollamaBaseUrl: string;
  apiKeys: { openai: string; anthropic: string; gemini: string };
  /** Selected model, remembered per provider. */
  models: Record<ProviderId, string>;
  /** Whether a connection test has ever succeeded, per provider. */
  verified: Record<ProviderId, boolean>;
  sttEngine: 'whisper' | 'webspeech';
  whisperModel: 'base' | 'small';
  ttsEnabled: boolean;
  ttsVoice: string;
  ttsRate: number;
  silenceTimeoutSec: number;
  questionCount: number;
  /** Last used interview mode. */
  mode: InterviewMode;
}

export const SETTINGS_KEY = 'mockmate.settings.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'ollama',
  ollamaBaseUrl: 'http://localhost:11434',
  apiKeys: { openai: '', anthropic: '', gemini: '' },
  models: { ollama: '', openai: '', anthropic: '', gemini: '' },
  verified: { ollama: false, openai: false, anthropic: false, gemini: false },
  sttEngine: 'whisper',
  whisperModel: 'base',
  ttsEnabled: true,
  ttsVoice: '',
  ttsRate: 1,
  silenceTimeoutSec: 2.5,
  questionCount: 6,
  mode: 'audio',
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function loadSettings(storage: StorageLike | null = defaultStorage()): AppSettings {
  const raw = storage?.getItem(SETTINGS_KEY);
  if (!raw) return structuredClone(DEFAULT_SETTINGS);
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      apiKeys: { ...DEFAULT_SETTINGS.apiKeys, ...(parsed.apiKeys ?? {}) },
      models: { ...DEFAULT_SETTINGS.models, ...(parsed.models ?? {}) },
      verified: { ...DEFAULT_SETTINGS.verified, ...(parsed.verified ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(
  settings: AppSettings,
  storage: StorageLike | null = defaultStorage(),
): void {
  storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
