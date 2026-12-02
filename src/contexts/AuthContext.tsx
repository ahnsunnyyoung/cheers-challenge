import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, clearToken, getToken, googleLoginUrl, setToken, type AppUser } from "@/lib/api";

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  signInWithGoogle: (redirectPath?: string) => Promise<void>;
  completeSignIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const loadUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const { user } = await api<{ user: AppUser }>("/auth/me");
      setUser(user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) clearToken();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    loadUser().finally(() => setLoading(false));
  }, [loadUser]);

  const signInWithGoogle = async (redirectPath?: string) => {
    // Google 로그인 후 /auth/callback에서 이 경로로 돌아온다.
    if (redirectPath) {
      localStorage.setItem("auth_redirect", redirectPath);
    }
    window.location.href = googleLoginUrl;
  };

  const completeSignIn = async (token: string) => {
    setToken(token);
    await loadUser();
  };

  const signOut = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    clearToken();
    setUser(null);
    navigate("/login");
  };

  return (
    <AuthContext.Provider value={{ user, loading, signInWithGoogle, completeSignIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
