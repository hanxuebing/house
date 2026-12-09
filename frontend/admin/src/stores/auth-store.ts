import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AdminRole = 'admin' | 'viewer';

interface AuthState {
  username: string;
  role: AdminRole | null;
  setLoginUser: (username: string) => void;
  syncEditPermission: (edit: boolean) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      username: '',
      role: null,
      setLoginUser: (username) => set({ username, role: null }),
      syncEditPermission: (edit) => {
        const nextRole: AdminRole = edit ? 'admin' : 'viewer';
        const currentName = get().username;
        const fallbackName = edit ? 'admin' : '';
        if (get().role !== nextRole || (!currentName && fallbackName)) {
          set({
            role: nextRole,
            username: currentName || fallbackName,
          });
        }
      },
      clearSession: () => set({ username: '', role: null }),
    }),
    {
      name: 'district17-admin-session',
    },
  ),
);
