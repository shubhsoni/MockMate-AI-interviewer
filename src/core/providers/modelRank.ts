import type { ProviderId } from './types.ts';

/**
 * Heuristic cost tier per model (1 = cheapest). API providers expose no pricing
 * endpoint, so we rank by well-known family tiers; unknown models land mid-tier.
 * Ollama is free/local — ranked by parameter count (smaller = faster) instead.
 */
export function modelCostTier(provider: ProviderId, model: string): number {
  const m = model.toLowerCase();
  switch (provider) {
    case 'openai': {
      if (/nano/.test(m)) return 1;
      if (/mini/.test(m)) return 2; // gpt-4o-mini, gpt-4.1-mini, o3-mini, gpt-5-mini
      if (/gpt-3\.5/.test(m)) return 2;
      if (/pro/.test(m)) return 6;
      if (/^o\d/.test(m)) return 5; // o1 / o3 / o4 reasoning models
      if (/turbo/.test(m)) return 4;
      return 4; // gpt-4o, gpt-4.1, gpt-5, chatgpt-4o-latest, ...
    }
    case 'anthropic': {
      if (/haiku/.test(m)) return 1;
      if (/sonnet/.test(m)) return 3;
      if (/opus|fable|mythos/.test(m)) return 5;
      return 3;
    }
    case 'gemini': {
      if (/flash-lite|flash-8b/.test(m)) return 1;
      if (/flash/.test(m)) return 2;
      if (/ultra/.test(m)) return 6;
      if (/pro/.test(m)) return 4;
      return 3;
    }
    case 'ollama': {
      // Free either way; order by parameter count so faster models come first.
      const match = m.match(/(\d+(?:\.\d+)?)\s*b\b/);
      if (match) {
        const size = Number(match[1]);
        if (size <= 4) return 1;
        if (size <= 9) return 2;
        if (size <= 16) return 3;
        if (size <= 35) return 4;
        return 5;
      }
      return 2; // unpinned tags (e.g. "llama3.2") are usually the small default
    }
  }
}

/** Sort models cheapest-first (stable within a tier: alphabetical). */
export function rankModelsCheapestFirst(provider: ProviderId, models: string[]): string[] {
  return [...models].sort((a, b) => {
    const diff = modelCostTier(provider, a) - modelCostTier(provider, b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

/** Short label shown next to the model name in the picker. */
export function costBadge(provider: ProviderId, model: string): string {
  if (provider === 'ollama') return 'local · free';
  const tier = modelCostTier(provider, model);
  if (tier <= 2) return '$';
  if (tier <= 4) return '$$';
  return '$$$';
}
