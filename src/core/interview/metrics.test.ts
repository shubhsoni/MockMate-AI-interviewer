import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMetrics } from './metrics.ts';

test('computes word count and wpm', () => {
  const text = Array(30).fill('word').join(' ');
  const m = computeMetrics(text, 15);
  assert.equal(m.words, 30);
  assert.equal(m.wpm, 120);
});

test('counts filler words including multi-word fillers', () => {
  const m = computeMetrics('Um, I think, you know, it was like, uh, fine. I like Python.', 10);
  // um, you know, like (x2 — heuristic counts both), uh
  assert.equal(m.fillers, 5);
});

test('handles empty answers and zero duration', () => {
  const m = computeMetrics('', 0);
  assert.equal(m.words, 0);
  assert.equal(m.wpm, 0);
  assert.equal(m.fillers, 0);
});
