import type { ChatMessage, ChatOptions, LLMProvider } from './types.ts';
import { type ProviderError, safeFetch, throwIfNotOk } from './types.ts';
import { streamSse } from './sse.ts';

const VISION_MODEL_RE = /gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|omni|^o\d/i;

export class OpenAiProvider implements LLMProvider {
  readonly id = 'openai' as const;
  readonly baseUrl: string;
  private apiKey: string;

  constructor(apiKey: string, baseUrl = 'https://api.openai.com/v1') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.apiKey}`,
      'content-type': 'application/json',
    };
  }

  async listModels(): Promise<string[]> {
    const res = await safeFetch(`${this.baseUrl}/models`, { headers: this.headers() });
    await throwIfNotOk(res);
    const json = (await res.json()) as { data?: { id: string }[] };
    return (json.data ?? [])
      .map((m) => m.id)
      .filter((id) => /^(gpt-|chatgpt|o\d)/.test(id))
      .sort()
      .reverse();
  }

  async chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (token: string) => void,
  ): Promise<string> {
    const body = {
      model: opts.model,
      stream: true,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
      messages: messages.map((m) => {
        const hasImage = m.content.some((p) => p.type === 'image');
        if (!hasImage) {
          return {
            role: m.role,
            content: m.content.map((p) => (p.type === 'text' ? p.text : '')).join('\n'),
          };
        }
        return {
          role: m.role,
          content: m.content.map((p) =>
            p.type === 'text'
              ? { type: 'text', text: p.text }
              : {
                  type: 'image_url',
                  image_url: { url: `data:${p.mimeType};base64,${p.base64}` },
                },
          ),
        };
      }),
    };
    const res = await safeFetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: opts.signal ?? null,
    });
    await throwIfNotOk(res);
    let text = '';
    await streamSse(res, (data) => {
      let obj: { choices?: { delta?: { content?: string } }[] };
      try {
        obj = JSON.parse(data);
      } catch {
        return;
      }
      const t = obj.choices?.[0]?.delta?.content;
      if (t) {
        text += t;
        onToken?.(t);
      }
    });
    return text;
  }

  async supportsVision(model: string): Promise<boolean | 'unknown'> {
    return VISION_MODEL_RE.test(model) ? true : 'unknown';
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
