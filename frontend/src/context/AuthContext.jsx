import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { authApi } from '../api/authApi';
import { registerUnauthorizedHandler } from '../api/client';
import {
  clearStoredSession,
  getStoredToken,
  readStoredSession,
  writeStoredSession,
} from '../utils/authSession';

const AuthContext = createContext(null);

const EMPTY_SESSION = {
  token: null,
  expiresAt: null,
  user: null,
};

export function AuthProvider({ children }) {
  const [initialSnapshot] = useState(() => readStoredSession());
  const [session, setSession] = useState(() => initialSnapshot || EMPTY_SESSION);
  const [initializing, setInitializing] = useState(() => Boolean(initialSnapshot?.token));
  const [sessionExpired, setSessionExpired] = useState(false);

  const persistLoginResponse = useCallback((loginResponse) => {
    const saved = writeStoredSession({
      token: loginResponse?.token,
      expiresAt: loginResponse?.expiresAt ?? null,
      user: loginResponse?.user,
    });
    setSession(saved || EMPTY_SESSION);
    setSessionExpired(false);
    setInitializing(false);
    return saved?.user || null;
  }, []);

  useEffect(() => {
    const unsubscribe = registerUnauthorizedHandler(() => {
      clearStoredSession();
      setSession(EMPTY_SESSION);
      setSessionExpired(true);
      setInitializing(false);
    });

    if (!initialSnapshot?.token) {
      return unsubscribe;
    }

    let active = true;
    authApi
      .getCurrentUser()
      .then((freshUser) => {
        if (!active) return;
        const updated = writeStoredSession({
          token: initialSnapshot.token,
          expiresAt: initialSnapshot.expiresAt,
          user: freshUser,
        });
        setSession(updated || EMPTY_SESSION);
      })
      .catch(() => {
        if (!active) return;
        clearStoredSession();
        setSession(EMPTY_SESSION);
      })
      .finally(() => {
        if (active) {
          setInitializing(false);
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [initialSnapshot]);

  const login = useCallback(
    async ({ username, password }) => {
      const data = await authApi.login({ username, password });
      return persistLoginResponse(data);
    },
    [persistLoginResponse]
  );

  const customerSignup = useCallback(
    async (payload) => {
      const data = await authApi.customerSignup(payload);
      return persistLoginResponse(data);
    },
    [persistLoginResponse]
  );

  const refreshSession = useCallback(async () => {
    const currentToken = session.token || getStoredToken();
    if (!currentToken) {
      clearStoredSession();
      setSession(EMPTY_SESSION);
      return null;
    }
    const freshUser = await authApi.getCurrentUser();
    const updated = writeStoredSession({
      token: currentToken,
      expiresAt: session.expiresAt,
      user: freshUser,
    });
    setSession(updated || EMPTY_SESSION);
    return updated?.user || null;
  }, [session.token, session.expiresAt]);

  const logout = useCallback(async () => {
    const hasToken = Boolean(session.token || getStoredToken());
    try {
      if (hasToken) {
        await authApi.logout();
      }
    } catch {
      // Clear client state even if the token is already expired or backend is unreachable
    } finally {
      clearStoredSession();
      setSession(EMPTY_SESSION);
      setSessionExpired(false);
      setInitializing(false);
    }
  }, [session.token]);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const value = useMemo(
    () => ({
      user: session.user,
      token: session.token,
      expiresAt: session.expiresAt,
      initializing,
      sessionExpired,
      isAuthenticated: Boolean(session.token && session.user),
      login,
      customerSignup,
      logout,
      refreshSession,
      clearSessionExpired,
    }),
    [
      session.user,
      session.token,
      session.expiresAt,
      initializing,
      sessionExpired,
      login,
      customerSignup,
      logout,
      refreshSession,
      clearSessionExpired,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
