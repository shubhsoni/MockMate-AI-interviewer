export type ProviderId = 'ollama' | 'openai' | 'anthropic' | 'gemini';

export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'image'; base64: string; mimeType: string };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: MessagePart[];
}

export interface ChatOptions {
  model: string;
  json?: boolean;
  signal?: AbortSignal;
  maxTokens?: number;
}

export class ProviderError extends Error {
  status: number | undefined;
  isNetworkError: boolean;

  constructor(message: string, status?: number, isNetworkError = false) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export interface LLMProvider {
  readonly id: ProviderId;
  listModels(): Promise<string[]>;
  chat(
    messages: ChatMessage[],
    opts: ChatOptions,
    onToken?: (token: string) => void,
  ): Promise<string>;
  supportsVision(model: string): Promise<boolean | 'unknown'>;
  testConnection(): Promise<{ ok: boolean; error?: string }>;
}

export function textOf(parts: MessagePart[]): string {
  return parts
    .filter((p): p is Extract<MessagePart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('\n');
}

export function imagesOf(parts: MessagePart[]): Extract<MessagePart, { type: 'image' }>[] {
  return parts.filter((p): p is Extract<MessagePart, { type: 'image' }> => p.type === 'image');
}

export async function throwIfNotOk(res: Response): Promise<void> {
  if (res.ok) return;
  let detail = '';
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    /* ignore */
  }
  throw new ProviderError(`HTTP ${res.status}: ${detail || res.statusText}`, res.status);
}

/** Wrap fetch-level failures (CORS, refused connection) in a typed error. */
export async function safeFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    const msg = e instanceof Error ? e.message : String(e);
    throw new ProviderError(`Network error: ${msg}`, undefined, true);
  }
}
