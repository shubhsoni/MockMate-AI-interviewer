import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costBadge, modelCostTier, rankModelsCheapestFirst } from './modelRank.ts';

test('anthropic: haiku < sonnet < opus', () => {
  const ranked = rankModelsCheapestFirst('anthropic', [
    'claude-opus-4-8',
    'claude-sonnet-4-5',
    'claude-haiku-4-5',
  ]);
  assert.deepEqual(ranked, ['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-opus-4-8']);
});

test('openai: nano < mini < standard < reasoning/pro', () => {
  const ranked = rankModelsCheapestFirst('openai', [
    'o3',
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-4.1-nano',
    'o3-mini',
  ]);
  assert.deepEqual(ranked, ['gpt-4.1-nano', 'gpt-4o-mini', 'o3-mini', 'gpt-4o', 'o3']);
});

test('gemini: flash-lite < flash < pro', () => {
  const ranked = rankModelsCheapestFirst('gemini', [
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
  ]);
  assert.deepEqual(ranked, ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro']);
});

test('ollama: ranked by parameter count, smaller first', () => {
  const ranked = rankModelsCheapestFirst('ollama', [
    'llama3.1:70b',
    'qwen2.5vl:7b',
    'gemma3:4b',
    'qwen2.5:14b',
  ]);
  assert.deepEqual(ranked, ['gemma3:4b', 'qwen2.5vl:7b', 'qwen2.5:14b', 'llama3.1:70b']);
});

test('stable alphabetical order within the same tier', () => {
  const ranked = rankModelsCheapestFirst('anthropic', [
    'claude-sonnet-4-5',
    'claude-sonnet-4-0',
  ]);
  assert.deepEqual(ranked, ['claude-sonnet-4-0', 'claude-sonnet-4-5']);
});

test('unknown models land mid-tier, not first', () => {
  assert.ok(modelCostTier('openai', 'mystery-model') > modelCostTier('openai', 'gpt-4o-mini'));
  assert.ok(modelCostTier('anthropic', 'claude-next') > modelCostTier('anthropic', 'claude-haiku-4-5'));
});

test('cost badges', () => {
  assert.equal(costBadge('anthropic', 'claude-haiku-4-5'), '$');
  assert.equal(costBadge('anthropic', 'claude-sonnet-4-5'), '$$');
  assert.equal(costBadge('anthropic', 'claude-opus-4-8'), '$$$');
  assert.equal(costBadge('ollama', 'llama3.1:70b'), 'local · free');
});
