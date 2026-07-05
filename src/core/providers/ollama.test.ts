import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OllamaProvider } from './ollama.ts';
import { mockFetch, streamResponse } from '../testUtils.ts';

const ndjson = (objs: unknown[]) => objs.map((o) => `${JSON.stringify(o)}\n`);

test('ollama chat: request shape, streaming, images, json mode', async () => {
  const calls = mockFetch(() =>
    streamResponse(
      ndjson([
        { message: { content: 'Hel' } },
        { message: { content: 'lo' }, done: true },
      ]),
    ),
  );
  const p = new OllamaProvider('http://localhost:11434/');
  const tokens: string[] = [];
  const out = await p.chat(
    [
      { role: 'system', content: [{ type: 'text', text: 'sys' }] },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'hi' },
          { type: 'image', base64: 'AAA', mimeType: 'image/jpeg' },
        ],
      },
    ],
    { model: 'llama3', json: true },
    (t) => tokens.push(t),
  );
  assert.equal(out, 'Hello');
  assert.deepEqual(tokens, ['Hel', 'lo']);
  assert.equal(calls[0].url, 'http://localhost:11434/api/chat');
  const body = calls[0].body as {
    model: string;
    format?: string;
    messages: { role: string; content: string; images?: string[] }[];
  };
  assert.equal(body.model, 'llama3');
  assert.equal(body.format, 'json');
  assert.equal(body.messages[0].content, 'sys');
  assert.equal(body.messages[1].content, 'hi');
  assert.deepEqual(body.messages[1].images, ['AAA']);
});

test('ollama listModels parses /api/tags', async () => {
  mockFetch(() =>
    new Response(JSON.stringify({ models: [{ name: 'llama3' }, { name: 'qwen2.5vl' }] })),
  );
  const p = new OllamaProvider('http://localhost:11434');
  assert.deepEqual(await p.listModels(), ['llama3', 'qwen2.5vl']);
});

test('ollama supportsVision reads capabilities and caches', async () => {
  const calls = mockFetch(() =>
    new Response(JSON.stringify({ capabilities: ['completion', 'vision'] })),
  );
  const p = new OllamaProvider('http://localhost:11434');
  assert.equal(await p.supportsVision('qwen2.5vl'), true);
  assert.equal(await p.supportsVision('qwen2.5vl'), true);
  assert.equal(calls.length, 1); // second call served from cache
});

test('ollama testConnection maps network failure to CORS guidance', async () => {
  mockFetch(() => {
    throw new TypeError('Failed to fetch');
  });
  const p = new OllamaProvider('http://localhost:11434');
  const res = await p.testConnection();
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /OLLAMA_ORIGINS/);
});

test('ollama chat throws ProviderError with status on HTTP error', async () => {
  mockFetch(() => new Response('model not found', { status: 404 }));
  const p = new OllamaProvider('http://localhost:11434');
  await assert.rejects(
    p.chat([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], { model: 'x' }),
    (e: Error & { status?: number }) => e.status === 404,
  );
});
