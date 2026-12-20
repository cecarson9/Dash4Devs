import { createContext, useContext } from "react";
import type { AuthUser, Providers } from "../api/auth";

export interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  providers: Providers;
  error: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return value;
}
