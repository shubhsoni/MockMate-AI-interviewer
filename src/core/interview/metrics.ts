import type { AnswerMetrics } from '../../types.ts';

const FILLERS = [
  'um', 'uh', 'erm', 'hmm', 'like', 'you know', 'sort of', 'kind of', 'basically', 'actually',
];

export function computeMetrics(text: string, durationSec: number): AnswerMetrics {
  const words = (text.trim().match(/\S+/g) ?? []).length;
  const lower = text.toLowerCase();
  let fillers = 0;
  for (const f of FILLERS) {
    const re = new RegExp(`\\b${f.replace(/ /g, '\\s+')}\\b`, 'g');
    fillers += (lower.match(re) ?? []).length;
  }
  const wpm = durationSec > 0 ? Math.round(words / (durationSec / 60)) : 0;
  return { words, durationSec: Math.round(durationSec * 10) / 10, wpm, fillers };
}
