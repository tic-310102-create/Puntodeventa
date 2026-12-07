import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { setStoredToken } from '../api/client';
import type { CashSession, User } from '../types';

interface AuthState {
  user: User | null;
  token: string | null;
  activeCashSession: CashSession | null;
  setAuth: (token: string, user: User, activeCashSession: CashSession | null) => void;
  setActiveCashSession: (session: CashSession | null) => void;
  updateUser: (user: User, activeCashSession: CashSession | null) => void;
  logout: () => void;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      activeCashSession: null,

      setAuth: (token, user, activeCashSession) => {
        setStoredToken(token);
        set({ token, user, activeCashSession });
      },

      setActiveCashSession: (activeCashSession) => {
        set({ activeCashSession });
      },

      updateUser: (user, activeCashSession) => {
        set({ user, activeCashSession });
      },

      logout: () => {
        setStoredToken(null);
        set({ token: null, user: null, activeCashSession: null });
      },

      hasPermission: (permission) => {
        const user = get().user;
        if (!user) return false;
        if (user.role.slug === 'admin') return true;
        return user.permissions.includes(permission);
      },
    }),
    {
      name: 'pos_sicar_auth_state',
    }
  )
);
