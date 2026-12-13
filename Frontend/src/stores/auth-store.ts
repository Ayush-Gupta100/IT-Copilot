import { create } from "zustand";
import { persist } from "zustand/middleware";
import { authApi } from "@/services/auth-api";
import { clearTokens, setSessionExpiredHandler } from "@/services/api-client";
import { TOKEN_STORAGE_KEY } from "@/utils/env";
import type { User } from "@/types";

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** Set when the session expired (401 after failed refresh) — drives the expiry banner */
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string, department?: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearSessionExpired: () => void;
  setUser: (user: User | null) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      // Wire the API client's 401 handler into the store (single registration)
      setSessionExpiredHandler(() => {
        clearTokens();
        set({ user: null, isAuthenticated: false, sessionExpired: true });
      });

      return {
        user: null,
        isAuthenticated: false,
        isLoading: true,
        sessionExpired: false,

        login: async (email, password) => {
          const { user } = await authApi.login({ email, password });
          try {
            localStorage.setItem(TOKEN_STORAGE_KEY.USER, JSON.stringify(user));
          } catch { /* ignore */ }
          set({ user, isAuthenticated: true, sessionExpired: false });
          return user;
        },

        register: async (name, email, password, department) => {
          const { user } = await authApi.register({ name, email, password, department });
          try {
            localStorage.setItem(TOKEN_STORAGE_KEY.USER, JSON.stringify(user));
          } catch { /* ignore */ }
          set({ user, isAuthenticated: true, sessionExpired: false });
          return user;
        },

        logout: async () => {
          try {
            await authApi.logout();
          } catch {
            /* session already gone server-side — clear locally regardless */
          } finally {
            clearTokens();
            set({ user: null, isAuthenticated: false, sessionExpired: false });
          }
        },

        refreshUser: async () => {
          set({ isLoading: true });
          try {
            const user = await authApi.me();
            set({ user, isAuthenticated: true, isLoading: false });
          } catch {
            set({ user: null, isAuthenticated: false, isLoading: false });
          }
        },

        clearSessionExpired: () => set({ sessionExpired: false }),
        setUser: (user) => set({ user, isAuthenticated: !!user, isLoading: false }),
      };
    },
    {
      name: "itcopilot-auth",
      partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated }),
      onRehydrateStorage: () => (state) => {
        // After rehydration, verify the session with the backend once.
        if (state?.isAuthenticated) {
          void state.refreshUser();
        } else {
          state?.setUser(null);
        }
      },
    },
  ),
);

/** Role helpers — UI only. Authorization is ALWAYS enforced by the backend. */
export const hasRole = (user: User | null, roles: User["role"][]): boolean =>
  !!user && roles.includes(user.role);

export const isAdmin = (user: User | null) => hasRole(user, ["admin"]);
export const isEngineerOrAdmin = (user: User | null) => hasRole(user, ["engineer", "admin"]);
