import type { ChatMessage, ChatOptions, LLMProvider } from './types.ts';
import { ProviderError, imagesOf, safeFetch, textOf, throwIfNotOk } from './types.ts';
import { streamNdjson } from './sse.ts';

interface OllamaMessage {
  role: string;
  content: string;
  images?: string[];
}

export class OllamaProvider implements LLMProvider {
  readonly id = 'ollama' as const;
  readonly baseUrl: string;
  private visionCache = new Map<string, boolean>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async listModels(): Promise<string[]> {
    const res = await safeFetch(`${this.baseUrl}/api/tags`);
    await throwIfNotOk(res);
    const json = (await res.json()) as { models?: { name: string }[] };
    return (json.models ?? []).map((m) => m.name);
  }

  async chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (token: string) => void,
  ): Promise<string> {
    const body = {
      model: opts.model,
      stream: true,
      ...(opts.json ? { format: 'json' } : {}),
      messages: messages.map((m): OllamaMessage => {
        const images = imagesOf(m.content).map((i) => i.base64);
        return {
          role: m.role,
          content: textOf(m.content),
          ...(images.length ? { images } : {}),
        };
      }),
    };
    const res = await safeFetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal ?? null,
    });
    await throwIfNotOk(res);
    let text = '';
    let streamError: string | null = null;
    await streamNdjson(res, (obj) => {
      const o = obj as { message?: { content?: string }; error?: string };
      if (o.error) streamError = o.error;
      const t = o.message?.content;
      if (t) {
        text += t;
        onToken?.(t);
      }
    });
    if (streamError) throw new ProviderError(streamError);
    return text;
  }

  async supportsVision(model: string): Promise<boolean | 'unknown'> {
    const cached = this.visionCache.get(model);
    if (cached !== undefined) return cached;
    try {
      const res = await safeFetch(`${this.baseUrl}/api/show`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model }),
      });
      await throwIfNotOk(res);
      const json = (await res.json()) as { capabilities?: string[] };
      const vision = (json.capabilities ?? []).includes('vision');
      this.visionCache.set(model, vision);
      return vision;
    } catch {
      return 'unknown';
    }
  }

  async testConnection(): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.listModels();
      return { ok: true };
    } catch (e) {
      const err = e as ProviderError;
      if (err.isNetworkError) {
        return {
          ok: false,
          error:
            'Could not reach Ollama. Make sure it is running, and that browser access is allowed: ' +
            'run `launchctl setenv OLLAMA_ORIGINS "*"` then restart the Ollama app ' +
            '(or start it with `OLLAMA_ORIGINS="*" ollama serve`).',
        };
      }
      return { ok: false, error: err.message };
    }
  }
}
