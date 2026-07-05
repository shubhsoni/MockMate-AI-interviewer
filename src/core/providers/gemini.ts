import type { ChatMessage, ChatOptions, LLMProvider } from './types.ts';
import { type ProviderError, textOf, safeFetch, throwIfNotOk } from './types.ts';
import { streamSse } from './sse.ts';

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export class GeminiProvider implements LLMProvider {
  readonly id = 'gemini' as const;
  readonly baseUrl: string;
  private apiKey: string;

  constructor(apiKey: string, baseUrl = 'https://generativelanguage.googleapis.com/v1beta') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private headers(): Record<string, string> {
    return {
      'x-goog-api-key': this.apiKey,
      'content-type': 'application/json',
    };
  }

  async listModels(): Promise<string[]> {
    const res = await safeFetch(`${this.baseUrl}/models?pageSize=100`, {
      headers: this.headers(),
    });
    await throwIfNotOk(res);
    const json = (await res.json()) as {
      models?: { name: string; supportedGenerationMethods?: string[] }[];
    };
    return (json.models ?? [])
      .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((id) => !/embedding|aqa|imagen|tts|image-generation/i.test(id));
  }

  async chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (token: string) => void,
  ): Promise<string> {
    // Gemini takes the system prompt as a dedicated field; roles are user/model.
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => textOf(m.content))
      .join('\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: m.content.map((p): GeminiPart =>
          p.type === 'text'
            ? { text: p.text }
            : { inlineData: { mimeType: p.mimeType, data: p.base64 } },
        ),
      }));
    const body = {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents,
      generationConfig: {
        ...(opts.json ? { responseMimeType: 'application/json' } : {}),
        ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}),
      },
    };
    const res = await safeFetch(
      `${this.baseUrl}/models/${opts.model}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: opts.signal ?? null,
      },
    );
    await throwIfNotOk(res);
    let text = '';
    await streamSse(res, (data) => {
      let obj: { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      try {
        obj = JSON.parse(data);
      } catch {
        return;
      }
      for (const part of obj.candidates?.[0]?.content?.parts ?? []) {
        if (part.text) {
          text += part.text;
          onToken?.(part.text);
        }
      }
    });
    return text;
  }

  async supportsVision(): Promise<boolean | 'unknown'> {
    return true; // current Gemini generateContent models are multimodal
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
