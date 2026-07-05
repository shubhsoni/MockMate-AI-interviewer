import { useEffect, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import type { AnswerMetrics } from '../types.ts';

interface Props {
  hint: string | null;
  metrics: AnswerMetrics | null;
}

/** Private real-time coaching: LLM hint + locally computed delivery metrics. */
export default function CoachChip({ hint, metrics }: Props) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(false); // new hint → show again
  }, [hint]);

  if (!hint && !metrics) return null;
  if (dismissed) return null;

  return (
    <div className="flex items-center gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 text-sm">
      <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
      <div className="flex-1 min-w-0">
        {hint && <span className="text-amber-200">{hint}</span>}
        {metrics && metrics.words > 0 && (
          <span className="text-amber-200/60 text-xs ml-2">
            {metrics.wpm > 0 && `${metrics.wpm} wpm · `}
            {metrics.words} words
            {metrics.fillers > 0 && ` · ${metrics.fillers} filler${metrics.fillers > 1 ? 's' : ''}`}
          </span>
        )}
      </div>
      <button onClick={() => setDismissed(true)} className="text-amber-400/60 hover:text-amber-300 shrink-0">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
