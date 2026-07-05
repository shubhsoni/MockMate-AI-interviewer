import { useEffect, useState } from 'react';
import { X, Plug, Eye, EyeOff, Check, AlertTriangle, Loader2 } from 'lucide-react';
import { useSettings } from '../hooks/useSettings.tsx';
import { createProvider } from '../core/providers/factory.ts';
import type { ProviderId } from '../core/providers/types.ts';
import { costBadge, rankModelsCheapestFirst } from '../core/providers/modelRank.ts';
import { listVoices } from '../core/tts/webSpeechTts.ts';

interface Props {
  onClose: () => void;
}

const PROVIDERS: { id: ProviderId; label: string; note: string }[] = [
  { id: 'ollama', label: 'Ollama', note: 'local, open source' },
  { id: 'openai', label: 'OpenAI', note: 'cloud, API key' },
  { id: 'anthropic', label: 'Anthropic', note: 'cloud, API key' },
  { id: 'gemini', label: 'Gemini', note: 'cloud, API key' },
];

const KEY_PLACEHOLDERS: Record<string, string> = {
  openai: 'sk-...',
  anthropic: 'sk-ant-...',
  gemini: 'AIza...',
};

export default function SettingsModal({ onClose }: Props) {
  const { settings, update } = useSettings();
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [voices, setVoices] = useState(listVoices());

  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const refresh = () => setVoices(listVoices());
    speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => speechSynthesis.removeEventListener('voiceschanged', refresh);
  }, []);

  // Reset connection feedback when switching provider
  useEffect(() => {
    setTestError(null);
    setModels([]);
  }, [settings.provider]);

  const testConnection = async () => {
    setTesting(true);
    setTestError(null);
    setModels([]);
    try {
      const provider = createProvider(settings);
      const result = await provider.testConnection();
      if (!result.ok) {
        setTestError(result.error ?? 'Connection failed');
        return;
      }
      const list = rankModelsCheapestFirst(settings.provider, await provider.listModels());
      setModels(list);
      update((d) => {
        d.verified[d.provider] = true;
        // Default to the cheapest available model
        if (!d.models[d.provider] && list.length > 0) d.models[d.provider] = list[0];
      });
    } catch (e) {
      setTestError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const p = settings.provider;
  const verified = settings.verified[p];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex justify-between items-center px-6 py-4 border-b border-slate-700 sticky top-0 bg-slate-800 z-10">
          <h2 className="text-lg font-bold text-white">Settings</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Provider */}
          <section>
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Model provider</h3>
            <div className="grid grid-cols-2 gap-2">
              {PROVIDERS.map((prov) => (
                <button
                  key={prov.id}
                  onClick={() => update((d) => void (d.provider = prov.id))}
                  className={`p-3 rounded-xl border text-left transition ${
                    p === prov.id
                      ? 'bg-blue-600/20 border-blue-500 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <div className="font-medium text-sm">{prov.label}</div>
                  <div className="text-xs opacity-70">{prov.note}</div>
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              {p === 'ollama' ? (
                <label className="block">
                  <span className="text-xs text-slate-400">Base URL</span>
                  <input
                    value={settings.ollamaBaseUrl}
                    onChange={(e) => update((d) => void (d.ollamaBaseUrl = e.target.value))}
                    className="mt-1 w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                    placeholder="http://localhost:11434"
                  />
                </label>
              ) : (
                <label className="block">
                  <span className="text-xs text-slate-400">API key (stored only in this browser)</span>
                  <div className="mt-1 flex gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={settings.apiKeys[p]}
                      onChange={(e) => update((d) => void (d.apiKeys[p as keyof typeof d.apiKeys] = e.target.value))}
                      className="flex-1 bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                      placeholder={KEY_PLACEHOLDERS[p] ?? ''}
                    />
                    <button
                      onClick={() => setShowKey(!showKey)}
                      className="px-3 bg-slate-900 border border-slate-600 rounded-lg text-slate-400 hover:text-white"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>
              )}

              <div className="flex items-center gap-3">
                <button
                  onClick={testConnection}
                  disabled={testing}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition"
                >
                  {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plug className="w-4 h-4" />}
                  Test connection
                </button>
                {verified && !testError && (
                  <span className="flex items-center gap-1 text-emerald-400 text-xs">
                    <Check className="w-4 h-4" /> Verified
                  </span>
                )}
              </div>

              {testError && (
                <div className="flex gap-2 items-start bg-amber-900/20 border border-amber-600/40 rounded-lg p-3 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words whitespace-pre-wrap">{testError}</span>
                </div>
              )}

              {(models.length > 0 || settings.models[p]) && (
                <label className="block">
                  <span className="text-xs text-slate-400">Model (sorted cheapest first)</span>
                  <select
                    value={settings.models[p]}
                    onChange={(e) => update((d) => void (d.models[d.provider] = e.target.value))}
                    className="mt-1 w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                  >
                    {(models.includes(settings.models[p])
                      ? models
                      : [settings.models[p], ...models]
                    )
                      .filter(Boolean)
                      .map((m) => (
                        <option key={m} value={m}>
                          {m} — {costBadge(p, m)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
          </section>

          {/* Speech-to-text */}
          <section>
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Speech-to-text</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => update((d) => void (d.sttEngine = 'whisper'))}
                className={`p-3 rounded-xl border text-left transition ${
                  settings.sttEngine === 'whisper'
                    ? 'bg-blue-600/20 border-blue-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                <div className="font-medium text-sm">Whisper (local)</div>
                <div className="text-xs opacity-70">open source, private, one-time download</div>
              </button>
              <button
                onClick={() => update((d) => void (d.sttEngine = 'webspeech'))}
                className={`p-3 rounded-xl border text-left transition ${
                  settings.sttEngine === 'webspeech'
                    ? 'bg-blue-600/20 border-blue-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                <div className="font-medium text-sm">Browser native</div>
                <div className="text-xs opacity-70">zero download; Chrome may use cloud</div>
              </button>
            </div>
            {settings.sttEngine === 'whisper' && (
              <label className="block mt-3">
                <span className="text-xs text-slate-400">Whisper model</span>
                <select
                  value={settings.whisperModel}
                  onChange={(e) =>
                    update((d) => void (d.whisperModel = e.target.value as 'base' | 'small'))
                  }
                  className="mt-1 w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none"
                >
                  <option value="base">base — fast, ~200 MB</option>
                  <option value="small">small — more accurate, ~600 MB</option>
                </select>
              </label>
            )}
          </section>

          {/* Voice output */}
          <section>
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Voice output</h3>
            <label className="flex items-center gap-3 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={settings.ttsEnabled}
                onChange={(e) => update((d) => void (d.ttsEnabled = e.target.checked))}
                className="w-4 h-4 accent-blue-600"
              />
              Speak questions aloud (questions always shown as text too)
            </label>
            {settings.ttsEnabled && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-slate-400">Voice</span>
                  <select
                    value={settings.ttsVoice}
                    onChange={(e) => update((d) => void (d.ttsVoice = e.target.value))}
                    className="mt-1 w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  >
                    <option value="">System default</option>
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-slate-400">Rate: {settings.ttsRate.toFixed(1)}x</span>
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.1"
                    value={settings.ttsRate}
                    onChange={(e) => update((d) => void (d.ttsRate = Number(e.target.value)))}
                    className="mt-3 w-full accent-blue-600"
                  />
                </label>
              </div>
            )}
          </section>

          {/* Timing */}
          <section>
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Interview behaviour</h3>
            <label className="block">
              <span className="text-xs text-slate-400">
                Silence before auto-advancing: {settings.silenceTimeoutSec.toFixed(1)}s
              </span>
              <input
                type="range"
                min="1.5"
                max="6"
                step="0.5"
                value={settings.silenceTimeoutSec}
                onChange={(e) => update((d) => void (d.silenceTimeoutSec = Number(e.target.value)))}
                className="mt-2 w-full accent-blue-600"
              />
            </label>
          </section>
        </div>

        <div className="px-6 py-4 border-t border-slate-700 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
