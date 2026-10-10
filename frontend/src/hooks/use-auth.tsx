import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { api, endpoints, tokenStore } from "@/lib/api";
import type { TokenResponse, User } from "@/lib/types";

type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<User>;
  loginDemo: () => Promise<User>;
  logout: () => void;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() => (tokenStore.get() ? "loading" : "anonymous"));

  const logout = useCallback(() => {
    tokenStore.clear();
    queryClient.clear();
    setUser(null);
    setStatus("anonymous");
  }, [queryClient]);

  // Restore the session from a stored token.
  useEffect(() => {
    if (!tokenStore.get()) return;
    endpoints
      .me()
      .then((me) => {
        setUser(me);
        setStatus("authenticated");
      })
      .catch((error) => {
        if (axios.isAxiosError(error) && error.response?.status === 401) logout();
        else setStatus("anonymous");
      });
  }, [logout]);

  // Any 401 from the API means the session is over (expired token, deleted account...).
  useEffect(() => {
    const interceptor = api.interceptors.response.use(undefined, (error) => {
      const isLogin = String(error?.config?.url ?? "").startsWith("/auth/");
      if (axios.isAxiosError(error) && error.response?.status === 401 && !isLogin && tokenStore.get()) logout();
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(interceptor);
  }, [logout]);

  const start = useCallback(
    (response: TokenResponse) => {
      queryClient.clear();
      tokenStore.set(response.accessToken);
      setUser(response.user);
      setStatus("authenticated");
      return response.user;
    },
    [queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login: (email, password) => endpoints.login(email, password).then(start),
      loginDemo: () => endpoints.demo().then(start),
      logout,
      setUser,
    }),
    [user, status, start, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
