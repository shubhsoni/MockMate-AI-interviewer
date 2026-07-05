import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OpenAiProvider } from './openai.ts';
import { mockFetch, streamResponse } from '../testUtils.ts';

const sse = (objs: unknown[]) =>
  [...objs.map((o) => `data: ${JSON.stringify(o)}\n\n`), 'data: [DONE]\n\n'];

test('openai chat: auth header, json mode, streaming assembly', async () => {
  const calls = mockFetch(() =>
    streamResponse(
      sse([
        { choices: [{ delta: { content: 'A' } }] },
        { choices: [{ delta: { content: 'B' } }] },
        { choices: [{ delta: {} }] },
      ]),
    ),
  );
  const p = new OpenAiProvider('sk-test');
  const out = await p.chat(
    [{ role: 'user', content: [{ type: 'text', text: 'hello json' }] }],
    { model: 'gpt-4o-mini', json: true },
  );
  assert.equal(out, 'AB');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers.authorization, 'Bearer sk-test');
  const body = calls[0].body as {
    response_format?: { type: string };
    messages: { role: string; content: unknown }[];
  };
  assert.equal(body.response_format?.type, 'json_object');
  assert.equal(body.messages[0].content, 'hello json'); // plain string when no image
});

test('openai chat maps images to image_url data URIs', async () => {
  const calls = mockFetch(() => streamResponse(sse([{ choices: [{ delta: { content: 'x' } }] }])));
  const p = new OpenAiProvider('sk-test');
  await p.chat(
    [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'see' },
          { type: 'image', base64: 'QUJD', mimeType: 'image/jpeg' },
        ],
      },
    ],
    { model: 'gpt-4o' },
  );
  const body = calls[0].body as { messages: { content: { type: string; image_url?: { url: string } }[] }[] };
  const parts = body.messages[0].content;
  assert.equal(parts[0].type, 'text');
  assert.equal(parts[1].type, 'image_url');
  assert.equal(parts[1].image_url?.url, 'data:image/jpeg;base64,QUJD');
});

test('openai listModels filters to chat model families', async () => {
  mockFetch(() =>
    new Response(
      JSON.stringify({
        data: [{ id: 'gpt-4o' }, { id: 'whisper-1' }, { id: 'o3-mini' }, { id: 'dall-e-3' }],
      }),
    ),
  );
  const p = new OpenAiProvider('sk-test');
  const models = await p.listModels();
  assert.ok(models.includes('gpt-4o'));
  assert.ok(models.includes('o3-mini'));
  assert.ok(!models.includes('whisper-1'));
  assert.ok(!models.includes('dall-e-3'));
});

test('openai supportsVision heuristic', async () => {
  const p = new OpenAiProvider('sk-test');
  assert.equal(await p.supportsVision('gpt-4o-mini'), true);
  assert.equal(await p.supportsVision('gpt-3.5-turbo'), 'unknown');
});
