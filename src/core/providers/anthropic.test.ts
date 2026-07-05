import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnthropicProvider } from './anthropic.ts';
import { mockFetch, streamResponse } from '../testUtils.ts';

const sse = (objs: unknown[]) => objs.map((o) => `data: ${JSON.stringify(o)}\n\n`);

test('anthropic chat: headers, system extraction, streaming deltas', async () => {
  const calls = mockFetch(() =>
    streamResponse(
      sse([
        { type: 'message_start' },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi ' } },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'there' } },
        { type: 'message_stop' },
      ]),
    ),
  );
  const p = new AnthropicProvider('sk-ant-test');
  const out = await p.chat(
    [
      { role: 'system', content: [{ type: 'text', text: 'be brief' }] },
      { role: 'user', content: [{ type: 'text', text: 'hello' }] },
    ],
    { model: 'claude-sonnet-4-5' },
  );
  assert.equal(out, 'Hi there');
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers['x-api-key'], 'sk-ant-test');
  assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.ok(headers['anthropic-version']);
  const body = calls[0].body as {
    system?: string;
    max_tokens: number;
    messages: { role: string }[];
  };
  assert.equal(body.system, 'be brief');
  assert.ok(body.max_tokens > 0);
  assert.deepEqual(body.messages.map((m) => m.role), ['user']); // system not in messages
});

test('anthropic chat maps images to base64 source blocks', async () => {
  const calls = mockFetch(() =>
    streamResponse(sse([{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'x' } }])),
  );
  const p = new AnthropicProvider('sk-ant-test');
  await p.chat(
    [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'see' },
          { type: 'image', base64: 'QUJD', mimeType: 'image/png' },
        ],
      },
    ],
    { model: 'claude-sonnet-4-5' },
  );
  const body = calls[0].body as {
    messages: { content: { type: string; source?: { type: string; media_type: string; data: string } }[] }[];
  };
  const img = body.messages[0].content[1];
  assert.equal(img.type, 'image');
  assert.deepEqual(img.source, { type: 'base64', media_type: 'image/png', data: 'QUJD' });
});

test('anthropic listModels parses /v1/models', async () => {
  mockFetch(() =>
    new Response(JSON.stringify({ data: [{ id: 'claude-sonnet-4-5' }, { id: 'claude-haiku-4-5' }] })),
  );
  const p = new AnthropicProvider('sk-ant-test');
  assert.deepEqual(await p.listModels(), ['claude-sonnet-4-5', 'claude-haiku-4-5']);
});
