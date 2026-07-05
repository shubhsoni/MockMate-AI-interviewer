import { useEffect, useRef } from 'react';
import type { TranscriptEntry } from '../types.ts';

interface Props {
  transcript: TranscriptEntry[];
  pendingAnswer: string;
  partial: string;
}

export default function TranscriptPanel({ transcript, pendingAnswer, partial }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript.length, pendingAnswer, partial]);

  return (
    <div className="flex-1 overflow-y-auto space-y-3 pr-1">
      {transcript.map((e) => (
        <div key={e.id} className={`flex ${e.role === 'candidate' ? 'justify-end' : 'justify-start'}`}>
          <div
            className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
              e.role === 'candidate'
                ? 'bg-blue-600/90 text-white rounded-br-sm'
                : 'bg-slate-800 text-slate-200 border border-slate-700 rounded-bl-sm'
            }`}
          >
            {e.text}
          </div>
        </div>
      ))}
      {(pendingAnswer || partial) && (
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2.5 text-sm bg-blue-600/40 text-blue-100 border border-blue-500/30 italic">
            {pendingAnswer}
            {partial && <span className="opacity-60"> {partial}…</span>}
          </div>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
