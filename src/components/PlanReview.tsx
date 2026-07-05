import { useState } from 'react';
import { ArrowDown, ArrowUp, Play, Plus, Trash2, User } from 'lucide-react';
import type { PlanQuestion } from '../types.ts';

interface Props {
  plan: PlanQuestion[];
  onChange: (plan: PlanQuestion[]) => void;
  onStart: () => void;
}

export default function PlanReview({ plan, onChange, onStart }: Props) {
  const [newText, setNewText] = useState('');

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= plan.length) return;
    const next = [...plan];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const edit = (i: number, text: string) => {
    const next = [...plan];
    next[i] = { ...next[i], text };
    onChange(next);
  };

  const add = () => {
    if (!newText.trim()) return;
    onChange([...plan, { id: `u${Date.now()}`, text: newText.trim(), source: 'user' }]);
    setNewText('');
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl p-8 max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold text-white mb-1">Review your interview plan</h2>
        <p className="text-slate-400 text-sm mb-6">
          Edit, reorder, or remove questions before the interview begins. The interviewer may add
          follow-ups based on your answers.
        </p>

        <ul className="space-y-3 mb-6">
          {plan.map((q, i) => (
            <li key={q.id} className="bg-slate-900/60 border border-slate-700 rounded-xl p-3 flex gap-2 items-start">
              <span className="text-slate-500 text-sm font-mono pt-2 w-6 shrink-0">{i + 1}.</span>
              <div className="flex-1 min-w-0">
                <textarea
                  value={q.text}
                  onChange={(e) => edit(i, e.target.value)}
                  rows={2}
                  className="w-full bg-transparent text-slate-200 text-sm resize-none outline-none focus:bg-slate-900 rounded p-1"
                />
                <div className="flex gap-2 text-[11px] text-slate-500 mt-1">
                  {q.topic && <span className="bg-slate-800 px-1.5 py-0.5 rounded">{q.topic}</span>}
                  {q.difficulty && <span className="bg-slate-800 px-1.5 py-0.5 rounded">{q.difficulty}</span>}
                  {q.source === 'user' && (
                    <span className="bg-blue-900/40 text-blue-300 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <User className="w-3 h-3" /> yours
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-1 shrink-0">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="text-slate-500 hover:text-white disabled:opacity-20 p-0.5">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button onClick={() => move(i, 1)} disabled={i === plan.length - 1} className="text-slate-500 hover:text-white disabled:opacity-20 p-0.5">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onChange(plan.filter((_, j) => j !== i))}
                  disabled={plan.length <= 1}
                  className="text-slate-500 hover:text-red-400 disabled:opacity-20 p-0.5"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex gap-2 mb-6">
          <input
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            placeholder="Add another question..."
            className="flex-1 bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
          />
          <button onClick={add} className="bg-blue-600/20 text-blue-400 hover:bg-blue-600/40 p-2 rounded-lg transition">
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <button
          onClick={onStart}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
        >
          <Play className="w-5 h-5 fill-current" /> Begin Interview ({plan.length} questions)
        </button>
      </div>
    </div>
  );
}
