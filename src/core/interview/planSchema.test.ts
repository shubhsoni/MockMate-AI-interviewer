import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, parsePlan, parseTurn } from './planSchema.ts';

test('extractJson strips markdown fences and surrounding prose', () => {
  const raw = 'Here you go:\n```json\n{"a": 1}\n```\nHope that helps!';
  assert.deepEqual(JSON.parse(extractJson(raw)), { a: 1 });
});

test('parsePlan assigns ids and normalizes source', () => {
  const plan = parsePlan(
    JSON.stringify({
      questions: [
        { text: 'Tell me about yourself.', topic: 'intro', difficulty: 'easy' },
        { text: 'Design a rate limiter.', source: 'user' },
      ],
    }),
  );
  assert.equal(plan.length, 2);
  assert.equal(plan[0].id, 'q1');
  assert.equal(plan[0].source, 'ai');
  assert.equal(plan[1].source, 'user');
});

test('parsePlan rejects missing or empty questions', () => {
  assert.throws(() => parsePlan('{"questions": []}'));
  assert.throws(() => parsePlan('{"foo": 1}'));
  assert.throws(() => parsePlan('{"questions": [{"text": ""}]}'));
  assert.throws(() => parsePlan('total garbage'));
});

test('parseTurn parses a valid decision', () => {
  const turn = parseTurn('{"action":"follow_up","say":"Why that approach?","hint":"Quantify it"}');
  assert.deepEqual(turn, { action: 'follow_up', say: 'Why that approach?', hint: 'Quantify it' });
});

test('parseTurn falls back to next with raw text on invalid JSON', () => {
  const turn = parseTurn('Great answer, let us continue.');
  assert.equal(turn.action, 'next');
  assert.equal(turn.say, 'Great answer, let us continue.');
  assert.equal(turn.hint, null);
});

test('parseTurn treats unknown action and empty hint as next/null', () => {
  const turn = parseTurn('{"action":"weird","say":"ok","hint":"  "}');
  assert.equal(turn.action, 'next');
  assert.equal(turn.hint, null);
});
