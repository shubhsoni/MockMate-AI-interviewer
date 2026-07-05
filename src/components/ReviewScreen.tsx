import { FileText, RefreshCw, Sparkles, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { TranscriptEntry } from '../types.ts';

interface Props {
  feedback: string | null;
  generating: boolean;
  error: string | null;
  transcript: TranscriptEntry[];
  onExit: () => void;
}

export default function ReviewScreen({ feedback, generating, error, transcript, onExit }: Props) {
  const downloadTranscript = () => {
    const text = transcript
      .map((e) => `${e.role === 'candidate' ? 'Candidate' : 'Interviewer'}: ${e.text}`)
      .join('\n\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interview-transcript-${new Date().toISOString().slice(0, 19)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 md:p-8">
      <div className="bg-slate-900/95 border border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col md:flex-row overflow-hidden max-h-[90vh]">
        <div className="w-full md:w-1/3 bg-slate-800/50 p-6 md:p-8 border-r border-slate-700 flex flex-col justify-center">
          <h2 className="text-2xl font-bold text-white mb-2">Interview Complete</h2>
          <p className="text-slate-400 mb-8 text-sm">Review the AI feedback and save your transcript.</p>
          <div className="space-y-3">
            <button
              onClick={downloadTranscript}
              disabled={transcript.length === 0}
              className="w-full flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white font-medium py-3 rounded-xl transition"
            >
              <FileText className="w-4 h-4" /> Save Transcript
            </button>
            <button
              onClick={onExit}
              className="w-full flex items-center justify-center gap-2 border border-slate-600 hover:bg-slate-700 text-slate-300 font-medium py-3 rounded-xl transition"
            >
              <RefreshCw className="w-4 h-4" /> Start New
            </button>
          </div>
        </div>
        <div className="w-full md:w-2/3 p-6 md:p-8 bg-slate-900 overflow-y-auto">
          <div className="flex items-center gap-2 mb-6 text-blue-400">
            <Sparkles className="w-5 h-5" />
            <h3 className="font-bold text-lg uppercase tracking-wide">AI Feedback Report</h3>
          </div>
          {error && (
            <p className="text-red-400 text-sm mb-4">Feedback generation problem: {error}</p>
          )}
          {feedback ? (
            <div className="markdown-body text-slate-300 text-sm">
              <ReactMarkdown>{feedback}</ReactMarkdown>
              {generating && <Loader2 className="w-4 h-4 animate-spin text-blue-400 mt-2" />}
            </div>
          ) : generating ? (
            <div className="flex flex-col items-center justify-center py-12 space-y-4">
              <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
              <p className="text-slate-400 text-sm animate-pulse">Analyzing your responses…</p>
            </div>
          ) : (
            <div className="text-center py-12 text-slate-500">
              <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p>No feedback available — the interview ended before any answers were given.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
