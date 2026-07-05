import { useState } from 'react';
import SetupScreen from './components/SetupScreen.tsx';
import InterviewScreen from './components/InterviewScreen.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SettingsProvider } from './hooks/useSettings.tsx';
import type { InterviewConfig } from './types.ts';

export default function App() {
  const [config, setConfig] = useState<InterviewConfig | null>(null);

  return (
    <ErrorBoundary>
      <SettingsProvider>
        {config ? (
          <InterviewScreen config={config} onExit={() => setConfig(null)} />
        ) : (
          <SetupScreen onStart={setConfig} />
        )}
      </SettingsProvider>
    </ErrorBoundary>
  );
}
