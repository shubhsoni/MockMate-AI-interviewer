import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  loadSettings,
  saveSettings,
  type StorageLike,
} from './settings.ts';

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

test('returns defaults when storage is empty', () => {
  const s = loadSettings(fakeStorage());
  assert.deepEqual(s, DEFAULT_SETTINGS);
});

test('round-trips settings and merges nested objects with defaults', () => {
  const storage = fakeStorage();
  const s = loadSettings(storage);
  s.provider = 'anthropic';
  s.apiKeys.anthropic = 'sk-ant-x';
  s.models.anthropic = 'claude-sonnet-4-5';
  saveSettings(s, storage);

  const loaded = loadSettings(storage);
  assert.equal(loaded.provider, 'anthropic');
  assert.equal(loaded.apiKeys.anthropic, 'sk-ant-x');
  assert.equal(loaded.apiKeys.openai, ''); // default preserved
  assert.equal(loaded.models.anthropic, 'claude-sonnet-4-5');
});

test('survives corrupted storage', () => {
  const storage = fakeStorage();
  storage.data.set(SETTINGS_KEY, '{{{not json');
  assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
});

test('fills missing new fields from defaults (forward migration)', () => {
  const storage = fakeStorage();
  storage.data.set(SETTINGS_KEY, JSON.stringify({ provider: 'openai' }));
  const s = loadSettings(storage);
  assert.equal(s.provider, 'openai');
  assert.equal(s.silenceTimeoutSec, DEFAULT_SETTINGS.silenceTimeoutSec);
  assert.deepEqual(s.verified, DEFAULT_SETTINGS.verified);
});
