import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ApiError, login as apiLogin } from "./api";

interface Auth {
  token: string | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => void;
  /** Signs out when the API rejects the token, then rethrows. */
  guard: (error: unknown) => never;
}

const AuthContext = createContext<Auth | null>(null);

// The token lives only in memory: a reload signs the admin out by design.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const signIn = useCallback(async (username: string, password: string) => setToken(await apiLogin(username, password)), []);
  const signOut = useCallback(() => setToken(null), []);
  const guard = useCallback((error: unknown): never => {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setToken(null);
    throw error;
  }, []);
  const value = useMemo(() => ({ token, signIn, signOut, guard }), [token, signIn, signOut, guard]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
