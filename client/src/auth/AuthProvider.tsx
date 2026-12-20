import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { getMe, logout as logoutRequest, type AuthUser, type Providers } from "../api/auth";
import { AuthContext } from "./auth-context";

const emptyProviders: Providers = { github: false, google: false };

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [providers, setProviders] = useState<Providers>(emptyProviders);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await getMe();
      setUser(me.user);
      setProviders(me.providers);
      setError(null);
    } catch (err: unknown) {
      setUser(null);
      setError(err instanceof Error ? err.message : "Could not load sign-in");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch (err: unknown) {
      // Stay signed in. A failed logout leaves the server session active, and
      // /login would send the user straight back.
      setError(err instanceof Error ? err.message : "Could not sign out");
      return;
    }
    setUser(null);
    setError(null);
    window.location.assign("/login");
  }, []);

  const value = useMemo(
    () => ({ user, loading, providers, error, refresh, logout }),
    [user, loading, providers, error, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
