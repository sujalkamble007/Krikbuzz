"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AuthApiError,
  clearStoredToken,
  fetchMeRequest,
  getStoredToken,
  getTokenExpiryMs,
  isTokenExpired,
  setStoredToken,
  type AuthResponse,
  type PublicUser,
} from "../lib/auth-client";

import { unsubscribeWicketAlerts } from "../lib/push-client";

const MAX_TIMEOUT_MS = 2_147_483_647;

interface AuthContextValue {
  user: PublicUser | null;
  token: string | null;
  loading: boolean;
  login: (auth: AuthResponse) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    void unsubscribeWicketAlerts(token ?? getStoredToken()).catch(() => {});
    clearStoredToken();
    setToken(null);
    setUser(null);
    setLoading(false);
  }, [token]);

  const login = useCallback((auth: AuthResponse) => {
    setStoredToken(auth.token);
    setToken(auth.token);
    setUser(auth.user);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const hydrateSession = async () => {
      const storedToken = getStoredToken();
      if (!storedToken || isTokenExpired(storedToken)) {
        if (storedToken)
          void unsubscribeWicketAlerts(storedToken).catch(() => {});
        clearStoredToken();
        if (!cancelled) {
          setToken(null);
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        const verifiedUser = await fetchMeRequest(storedToken);
        if (!cancelled) {
          setToken(storedToken);
          setUser(verifiedUser);
          setLoading(false);
        }
      } catch (error) {
        if (error instanceof AuthApiError && error.status === 401) {
          void unsubscribeWicketAlerts(storedToken).catch(() => {});
          clearStoredToken();
        }
        if (!cancelled) {
          setToken(null);
          setUser(null);
          setLoading(false);
        }
      }
    };

    void hydrateSession();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token) return;

    const expiryMs = getTokenExpiryMs(token);
    if (expiryMs === null) return;

    const remainingMs = expiryMs - Date.now();
    const delay = Math.min(Math.max(remainingMs, 0), MAX_TIMEOUT_MS);

    const timer = window.setTimeout(() => {
      void unsubscribeWicketAlerts(token).catch(() => {});
      clearStoredToken();
      setToken(null);
      setUser(null);
      setLoading(false);
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      login,
      logout,
    }),
    [user, token, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
