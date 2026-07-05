import type { SttEngine } from './types.ts';
import type { AppSettings } from '../settings.ts';
import { WhisperStt } from './whisperStt.ts';
import { WebSpeechStt } from './webSpeechStt.ts';

export function createStt(settings: AppSettings): SttEngine {
  return settings.sttEngine === 'webspeech'
    ? new WebSpeechStt()
    : new WhisperStt(settings.whisperModel);
}
