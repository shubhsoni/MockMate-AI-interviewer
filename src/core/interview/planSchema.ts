import type { PlanQuestion } from '../../types.ts';

/** Pulls the first JSON object out of model output (strips markdown fences etc.). */
export function extractJson(text: string): string {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object found in model output');
  return cleaned.slice(start, end + 1);
}

export function parsePlan(text: string): PlanQuestion[] {
  const obj = JSON.parse(extractJson(text)) as { questions?: unknown };
  const raw = obj.questions;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Plan is missing a non-empty "questions" array');
  }
  return raw.map((q, i) => {
    const item = q as Record<string, unknown>;
    const t = typeof item.text === 'string' ? item.text.trim() : '';
    if (!t) throw new Error(`Question ${i + 1} has no text`);
    return {
      id: `q${i + 1}`,
      text: t,
      topic: typeof item.topic === 'string' ? item.topic : undefined,
      difficulty: typeof item.difficulty === 'string' ? item.difficulty : undefined,
      source: item.source === 'user' ? 'user' : 'ai',
    } satisfies PlanQuestion;
  });
}

export interface TurnDecision {
  action: 'follow_up' | 'next';
  say: string;
  hint: string | null;
}

/** Defensive parse of the per-turn decision. Falls back to treating raw text as a transition. */
export function parseTurn(text: string): TurnDecision {
  const fallback = (): TurnDecision => ({
    action: 'next',
    say: text.trim().slice(0, 300) || "Thanks — let's move on.",
    hint: null,
  });
  try {
    const obj = JSON.parse(extractJson(text)) as Record<string, unknown>;
    const say =
      typeof obj.say === 'string' && obj.say.trim() ? obj.say.trim() : fallback().say;
    return {
      action: obj.action === 'follow_up' ? 'follow_up' : 'next',
      say,
      hint: typeof obj.hint === 'string' && obj.hint.trim() ? obj.hint.trim() : null,
    };
  } catch {
    return fallback();
  }
}
