import type { LLMProvider, ProviderId } from './types.ts';
import { OllamaProvider } from './ollama.ts';
import { OpenAiProvider } from './openai.ts';
import { AnthropicProvider } from './anthropic.ts';
import { GeminiProvider } from './gemini.ts';
import type { AppSettings } from '../settings.ts';

export function createProvider(settings: AppSettings, id?: ProviderId): LLMProvider {
  const provider = id ?? settings.provider;
  switch (provider) {
    case 'ollama':
      return new OllamaProvider(settings.ollamaBaseUrl);
    case 'openai':
      return new OpenAiProvider(settings.apiKeys.openai);
    case 'anthropic':
      return new AnthropicProvider(settings.apiKeys.anthropic);
    case 'gemini':
      return new GeminiProvider(settings.apiKeys.gemini);
  }
}
