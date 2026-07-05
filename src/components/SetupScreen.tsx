import { useEffect, useState, type FormEvent } from 'react';
import {
  Video, Mic, MessageSquare, Briefcase, FileText, Play, Plus, Trash2, Save,
  LayoutTemplate, Settings as SettingsIcon,
} from 'lucide-react';
import type { InterviewConfig, InterviewMode, Template } from '../types.ts';
import { useSettings } from '../hooks/useSettings.tsx';
import SettingsModal from './SettingsModal.tsx';

interface Props {
  onStart: (config: InterviewConfig) => void;
}

const TEMPLATES_KEY = 'mockMateTemplates';

const MODES: { id: InterviewMode; label: string; desc: string; icon: typeof Mic }[] = [
  { id: 'text', label: 'Text only', desc: 'Type answers — no mic or camera', icon: MessageSquare },
  { id: 'audio', label: 'Audio', desc: 'Spoken Q&A with live transcript', icon: Mic },
  { id: 'video', label: 'Audio + Video', desc: 'Adds camera & screen share for vision models', icon: Video },
];

export default function SetupScreen({ onStart }: Props) {
  const { settings, update } = useSettings();
  const [activeTab, setActiveTab] = useState<'quick' | 'templates'>('quick');
  const [showSettings, setShowSettings] = useState(false);

  const [role, setRole] = useState('Staff MLE at Google');
  const [description, setDescription] = useState('ML system design');
  const [customQuestions, setCustomQuestions] = useState<string[]>([]);
  const [newQuestion, setNewQuestion] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [savedTemplates, setSavedTemplates] = useState<Template[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem(TEMPLATES_KEY);
    if (saved) {
      try {
        setSavedTemplates(JSON.parse(saved));
      } catch {
        /* ignore corrupt templates */
      }
    }
  }, []);

  const persistTemplates = (updated: Template[]) => {
    setSavedTemplates(updated);
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(updated));
  };

  const saveTemplate = () => {
    if (!templateName || !role) return;
    persistTemplates([
      ...savedTemplates,
      { id: Date.now().toString(), name: templateName, jobRole: role, jobDescription: description, questions: customQuestions },
    ]);
    setTemplateName('');
  };

  const loadTemplate = (t: Template) => {
    setRole(t.jobRole);
    setDescription(t.jobDescription);
    setCustomQuestions(t.questions);
    setActiveTab('quick');
  };

  const addQuestion = () => {
    if (newQuestion.trim()) {
      setCustomQuestions([...customQuestions, newQuestion.trim()]);
      setNewQuestion('');
    }
  };

  const model = settings.models[settings.provider];
  const ready = settings.verified[settings.provider] && Boolean(model);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!role || !description || !ready) return;
    onStart({
      jobRole: role,
      jobDescription: description,
      customQuestions: customQuestions.length > 0 ? customQuestions : undefined,
      mode: settings.mode,
      questionCount: settings.questionCount,
    });
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      <div className="max-w-4xl w-full bg-slate-800 rounded-2xl shadow-2xl overflow-hidden border border-slate-700 flex flex-col md:flex-row">
        {/* Sidebar */}
        <div className="md:w-64 bg-slate-900/50 border-r border-slate-700 p-6 flex flex-col gap-2">
          <div className="flex items-center space-x-2 mb-6 text-white font-bold text-xl">
            <div className="p-1.5 bg-blue-600 rounded-lg">
              <Video className="w-5 h-5" />
            </div>
            <span>MockMate</span>
          </div>
          <button
            onClick={() => setActiveTab('quick')}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === 'quick' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            <Play className="w-4 h-4" /> New Interview
          </button>
          <button
            onClick={() => setActiveTab('templates')}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === 'templates' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            <LayoutTemplate className="w-4 h-4" /> Templates
          </button>

          <div className="mt-auto pt-6 space-y-3">
            <button
              onClick={() => setShowSettings(true)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition ${ready ? 'border-slate-700 hover:border-slate-500' : 'border-amber-500/50 bg-amber-500/10 hover:border-amber-400'}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${ready ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  {settings.provider}
                  {ready ? ' · ready' : ' · setup needed'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{model || 'no model selected'}</div>
              </div>
              <SettingsIcon className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 p-8 bg-slate-800 h-[85vh] overflow-y-auto scrollbar-hide">
          {activeTab === 'quick' ? (
            <form onSubmit={handleSubmit} className="space-y-5 max-w-2xl mx-auto">
              <h2 className="text-2xl font-bold text-white">Setup Interview</h2>

              {/* Mode selector */}
              <div className="grid grid-cols-3 gap-2">
                {MODES.map((m) => {
                  const Icon = m.icon;
                  const active = settings.mode === m.id;
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => update((d) => void (d.mode = m.id))}
                      className={`p-3 rounded-xl border text-left transition ${active ? 'bg-blue-600/20 border-blue-500 text-white' : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500'}`}
                    >
                      <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-blue-400' : ''}`} />
                      <div className="text-sm font-medium">{m.label}</div>
                      <div className="text-[11px] opacity-70 leading-tight mt-0.5">{m.desc}</div>
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="text-slate-300 text-sm font-medium mb-2 flex items-center gap-2">
                  <Briefcase className="w-4 h-4" /> Target Role
                </label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="e.g. Product Manager"
                  required
                />
              </div>

              <div>
                <label className="text-slate-300 text-sm font-medium mb-2 flex items-center gap-2">
                  <FileText className="w-4 h-4" /> Context / Job Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 outline-none h-24 resize-none"
                  placeholder="Paste job description here..."
                  required
                />
              </div>

              <div className="flex items-center gap-3">
                <label className="text-slate-300 text-sm font-medium">Questions:</label>
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={settings.questionCount}
                  onChange={(e) =>
                    update((d) => void (d.questionCount = Math.max(3, Math.min(10, Number(e.target.value) || 6))))
                  }
                  className="w-20 bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm outline-none"
                />
                <span className="text-xs text-slate-500">generated from the role + JD (you can edit before starting)</span>
              </div>

              {/* Custom questions */}
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700">
                <h3 className="text-slate-300 text-sm font-medium mb-3 flex items-center gap-2">
                  <LayoutTemplate className="w-4 h-4" /> Must-ask Questions (optional)
                </h3>
                <div className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="Add a specific question to include..."
                    className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addQuestion())}
                  />
                  <button type="button" onClick={addQuestion} className="bg-blue-600/20 text-blue-400 hover:bg-blue-600/40 p-2 rounded-lg transition">
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
                {customQuestions.length > 0 && (
                  <ul className="space-y-2 max-h-40 overflow-y-auto">
                    {customQuestions.map((q, i) => (
                      <li key={i} className="flex justify-between items-start gap-2 bg-slate-800 p-2 rounded text-sm text-slate-300">
                        <span>{i + 1}. {q}</span>
                        <button type="button" onClick={() => setCustomQuestions(customQuestions.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Save template */}
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="Template name (to save)"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white w-full"
                />
                <button
                  type="button"
                  onClick={saveTemplate}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 rounded-lg text-sm font-medium whitespace-nowrap transition"
                >
                  <Save className="w-4 h-4" /> Save
                </button>
              </div>

              {!ready && (
                <p className="text-amber-400/90 text-sm">
                  Connect a model provider first — open{' '}
                  <button type="button" onClick={() => setShowSettings(true)} className="underline hover:text-amber-300">
                    Settings
                  </button>{' '}
                  and run "Test connection".
                </p>
              )}

              <button
                type="submit"
                disabled={!ready}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                <Play className="w-5 h-5 fill-current" /> Start Interview
              </button>
            </form>
          ) : (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-bold text-white mb-6">Saved Templates</h2>
              {savedTemplates.length === 0 ? (
                <div className="text-center py-12 text-slate-500 bg-slate-900/50 rounded-xl border border-slate-700 border-dashed">
                  <LayoutTemplate className="w-12 h-12 mx-auto mb-3 opacity-50" />
                  <p>No templates saved yet.</p>
                  <p className="text-sm mt-2">Create one in the "New Interview" tab.</p>
                </div>
              ) : (
                <div className="grid gap-4">
                  {savedTemplates.map((t) => (
                    <div key={t.id} className="bg-slate-700/50 hover:bg-slate-700 border border-slate-600 p-5 rounded-xl transition group">
                      <div className="flex justify-between items-start mb-2">
                        <h3 className="font-bold text-lg text-white">{t.name}</h3>
                        <button onClick={() => persistTemplates(savedTemplates.filter((x) => x.id !== t.id))} className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-blue-300 text-sm font-medium mb-1 flex items-center gap-1">
                        <Briefcase className="w-3 h-3" /> {t.jobRole}
                      </p>
                      <p className="text-slate-400 text-sm mb-4 line-clamp-2">{t.jobDescription}</p>
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-slate-500 bg-slate-800 px-2 py-1 rounded">
                          {t.questions.length} must-ask questions
                        </span>
                        <button onClick={() => loadTemplate(t)} className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition">
                          Load
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
