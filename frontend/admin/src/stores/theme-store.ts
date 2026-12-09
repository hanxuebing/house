import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

export function applyThemeToDom(mode: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      mode: 'light',
      setMode: (mode) => {
        applyThemeToDom(mode);
        set({ mode });
      },
      toggleMode: () => {
        const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
        applyThemeToDom(next);
        set({ mode: next });
      },
    }),
    {
      name: 'district17-admin-theme',
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyThemeToDom(state.mode);
        }
      },
    },
  ),
);
