"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, apiGet, apiPost } from "../services/api";

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  status: "ACTIVE" | "INACTIVE";
  roles: Array<{ id: string; name: string; permissions: string[] }>;
  permissions: string[];
};

type AuthContextValue = {
  user: AuthUser | null;
  status: "loading" | "signed-in" | "signed-out" | "error";
  error: string | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthContextValue["status"]>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<{ user: AuthUser }>("/api/auth/me")
      .then(({ user: currentUser }) => {
        if (active) {
          setUser(currentUser);
          setStatus("signed-in");
        }
      })
      .catch((cause: unknown) => {
        if (!active) {
          return;
        }
        if (cause instanceof ApiError && cause.status === 401) {
          setStatus("signed-out");
          return;
        }
        setError("The authentication service is unavailable. Check that the API is running.");
        setStatus("error");
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    const result = await apiPost<{ user: AuthUser }>("/api/auth/login", { email, password });
    setUser(result.user);
    setStatus("signed-in");
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiPost<{ signedOut: boolean }>("/api/auth/logout", {});
      setUser(null);
      setStatus("signed-out");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setUser(null);
        setStatus("signed-out");
      }
      throw cause;
    }
  }, []);

  const hasPermission = useCallback((permission: string) => user?.permissions.includes(permission) ?? false, [user]);
  const value = useMemo(
    () => ({ user, status, error, login, logout, hasPermission }),
    [user, status, error, login, logout, hasPermission]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
