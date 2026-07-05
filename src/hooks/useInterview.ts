import { useEffect, useState } from 'react';
import type { InterviewEngine, EngineSnapshot } from '../core/interview/engine.ts';

export function useInterview(engine: InterviewEngine | null): EngineSnapshot | null {
  const [snap, setSnap] = useState<EngineSnapshot | null>(engine?.getSnapshot() ?? null);
  useEffect(() => {
    if (!engine) {
      setSnap(null);
      return;
    }
    return engine.subscribe(setSnap);
  }, [engine]);
  return snap;
}
