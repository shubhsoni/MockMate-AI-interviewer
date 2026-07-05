import type { ChatMessage, ChatOptions, LLMProvider } from './types.ts';
import { type ProviderError, textOf, safeFetch, throwIfNotOk } from './types.ts';
import { streamSse } from './sse.ts';

export class AnthropicProvider implements LLMProvider {
  readonly id = 'anthropic' as const;
  readonly baseUrl: string;
  private apiKey: string;

  constructor(apiKey: string, baseUrl = 'https://api.anthropic.com/v1') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private headers(): Record<string, string> {
    return {
      'x-api-key': this.apiKey,
      'anthropic-version': '2023-06-01',
      // Required for direct browser (CORS) access — acceptable for a local personal tool.
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json',
    };
  }

  async listModels(): Promise<string[]> {
    const res = await safeFetch(`${this.baseUrl}/models`, { headers: this.headers() });
    await throwIfNotOk(res);
    const json = (await res.json()) as { data?: { id: string }[] };
    return (json.data ?? []).map((m) => m.id);
  }

  async chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (token: string) => void,
  ): Promise<string> {
    // Anthropic takes the system prompt as a top-level field.
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => textOf(m.content))
      .join('\n');
    const rest = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role,
        content: m.content.map((p) =>
          p.type === 'text'
            ? { type: 'text', text: p.text }
            : {
                type: 'image',
                source: { type: 'base64', media_type: p.mimeType, data: p.base64 },
              },
        ),
      }));
    const body = {
      model: opts.model,
      max_tokens: opts.maxTokens ?? 4096,
      stream: true,
      ...(system ? { system } : {}),
      messages: rest,
    };
    const res = await safeFetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: opts.signal ?? null,
    });
    await throwIfNotOk(res);
    let text = '';
    await streamSse(res, (data) => {
      let obj: { type?: string; delta?: { type?: string; text?: string } };
      try {
        obj = JSON.parse(data);
      } catch {
        return;
      }
      if (obj.type === 'content_block_delta' && obj.delta?.type === 'text_delta' && obj.delta.text) {
        text += obj.delta.text;
        onToken?.(obj.delta.text);
      }
    });
    return text;
  }

  async supportsVision(): Promise<boolean | 'unknown'> {
    return true; // all current Claude models accept images
  }

  async testConnection(): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.listModels();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as ProviderError).message };
    }
  }
}
