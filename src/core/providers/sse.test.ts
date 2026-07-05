import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLines, streamNdjson, streamSse } from './sse.ts';
import { streamResponse } from '../testUtils.ts';

test('readLines handles lines split across chunks', async () => {
  const lines: string[] = [];
  await readLines(streamResponse(['hel', 'lo\nwor', 'ld\n']), (l) => lines.push(l));
  assert.deepEqual(lines, ['hello', 'world']);
});

test('readLines flushes a trailing line without newline', async () => {
  const lines: string[] = [];
  await readLines(streamResponse(['a\nb']), (l) => lines.push(l));
  assert.deepEqual(lines, ['a', 'b']);
});

test('streamSse extracts data payloads and skips [DONE] and comments', async () => {
  const data: string[] = [];
  await streamSse(
    streamResponse(['event: x\ndata: {"a":1}\n\n', 'data: [DONE]\n\n']),
    (d) => data.push(d),
  );
  assert.deepEqual(data, ['{"a":1}']);
});

test('streamNdjson skips invalid JSON lines', async () => {
  const objs: unknown[] = [];
  await streamNdjson(streamResponse(['{"a":1}\nnot-json\n{"b":2}\n']), (o) => objs.push(o));
  assert.deepEqual(objs, [{ a: 1 }, { b: 2 }]);
});
