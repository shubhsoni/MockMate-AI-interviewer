/** Shared helpers for the node:test suite (not shipped in the app bundle). */
import type { ChatMessage, ChatOptions, LLMProvider } from './providers/types.ts';

export function streamResponse(chunks: string[], init?: ResponseInit): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, ...init });
}

export interface FetchCall {
  url: string;
  init: RequestInit | undefined;
  body: unknown;
}

/** Replaces globalThis.fetch; returns the recorded calls. */
export function mockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    let body: unknown;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url: String(url), init, body });
    return handler(String(url), init);
  }) as typeof fetch;
  return calls;
}

/** Scripted provider for engine tests. */
export class MockProvider implements LLMProvider {
  readonly id = 'ollama' as const;
  responses: string[] = [];
  requests: { messages: ChatMessage[]; opts: ChatOptions }[] = [];
  hang = false;

  async chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (t: string) => void,
  ): Promise<string> {
    this.requests.push({ messages, opts });
    if (this.hang) {
      return new Promise((_resolve, reject) => {
        opts.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    }
    const r = this.responses.shift() ?? '{"action":"next","say":"Okay.","hint":null}';
    onToken?.(r);
    return r;
  }

  async listModels(): Promise<string[]> {
    return ['mock-model'];
  }

  async supportsVision(): Promise<boolean | 'unknown'> {
    return true;
  }

  async testConnection(): Promise<{ ok: boolean; error?: string }> {
    return { ok: true };
  }
}

export class MockStt {
  onUtterance: ((t: string) => void) | null = null;
  started = 0;
  stopped = 0;

  async start(onU: (t: string) => void): Promise<void> {
    this.started += 1;
    this.onUtterance = onU;
  }

  async stop(): Promise<void> {
    this.stopped += 1;
  }
}

export class MockTts {
  spoken: string[] = [];
  cancelled = 0;

  async speak(text: string): Promise<void> {
    this.spoken.push(text);
  }

  cancel(): void {
    this.cancelled += 1;
  }
}
