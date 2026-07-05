import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GeminiProvider } from './gemini.ts';
import { mockFetch, streamResponse } from '../testUtils.ts';

const sse = (objs: unknown[]) => objs.map((o) => `data: ${JSON.stringify(o)}\n\n`);
const chunk = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });

test('gemini chat: headers, system extraction, role mapping, streaming', async () => {
  const calls = mockFetch(() => streamResponse(sse([chunk('Hel'), chunk('lo')])));
  const p = new GeminiProvider('AIza-test');
  const tokens: string[] = [];
  const out = await p.chat(
    [
      { role: 'system', content: [{ type: 'text', text: 'be brief' }] },
      { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'hello!' }] },
      { role: 'user', content: [{ type: 'text', text: 'again' }] },
    ],
    { model: 'gemini-2.5-flash' },
    (t) => tokens.push(t),
  );
  assert.equal(out, 'Hello');
  assert.deepEqual(tokens, ['Hel', 'lo']);
  assert.equal(
    calls[0].url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
  );
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers['x-goog-api-key'], 'AIza-test');
  const body = calls[0].body as {
    systemInstruction?: { parts: { text: string }[] };
    contents: { role: string }[];
  };
  assert.equal(body.systemInstruction?.parts[0].text, 'be brief');
  assert.deepEqual(body.contents.map((c) => c.role), ['user', 'model', 'user']);
});

test('gemini chat: json mode and image mapping', async () => {
  const calls = mockFetch(() => streamResponse(sse([chunk('{}')])));
  const p = new GeminiProvider('AIza-test');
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
    { model: 'gemini-2.5-flash', json: true },
  );
  const body = calls[0].body as {
    generationConfig: { responseMimeType?: string };
    contents: { parts: ({ text?: string } | { inlineData?: { mimeType: string; data: string } })[] }[];
  };
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  const img = body.contents[0].parts[1] as { inlineData: { mimeType: string; data: string } };
  assert.deepEqual(img.inlineData, { mimeType: 'image/jpeg', data: 'QUJD' });
});

test('gemini listModels filters to generateContent chat models', async () => {
  mockFetch(() =>
    new Response(
      JSON.stringify({
        models: [
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['generateContent', 'embedContent'] },
        ],
      }),
    ),
  );
  const p = new GeminiProvider('AIza-test');
  const models = await p.listModels();
  assert.deepEqual(models, ['gemini-2.5-flash', 'gemini-2.5-pro']);
});

test('gemini testConnection surfaces HTTP errors', async () => {
  mockFetch(() => new Response('API key not valid', { status: 400 }));
  const p = new GeminiProvider('bad-key');
  const res = await p.testConnection();
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /400/);
});
