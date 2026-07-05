import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { loadSettings, saveSettings, type AppSettings } from '../core/settings.ts';

interface SettingsCtx {
  settings: AppSettings;
  /** Mutate a draft copy; the result is persisted to localStorage. */
  update: (mutate: (draft: AppSettings) => void) => void;
}

const Ctx = createContext<SettingsCtx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const update = useCallback((mutate: (draft: AppSettings) => void) => {
    setSettings((prev) => {
      const draft = structuredClone(prev);
      mutate(draft);
      saveSettings(draft);
      return draft;
    });
  }, []);
  return <Ctx.Provider value={{ settings, update }}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
