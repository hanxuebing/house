import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';

interface ThemeState {
  mode: ThemeMode;
  semiDarkSidebar: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  toggleSemiDarkSidebar: () => void;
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
      semiDarkSidebar: true,
      setMode: (mode) => {
        applyThemeToDom(mode);
        set({ mode });
      },
      toggleMode: () => {
        const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
        applyThemeToDom(next);
        set({ mode: next });
      },
      toggleSemiDarkSidebar: () => {
        if (get().mode === 'dark') {
          applyThemeToDom('light');
          set({ mode: 'light', semiDarkSidebar: true });
          return;
        }
        set({ semiDarkSidebar: !get().semiDarkSidebar });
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
