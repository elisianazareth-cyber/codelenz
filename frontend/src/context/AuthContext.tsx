import React, { createContext, useContext, useState } from 'react';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  provider: 'email' | 'github';
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, displayName?: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  loginWithGithub: (githubUsername: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = 'codelenz_session_user';

function formatFriendlyName(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!cleaned) return 'Developer';
  return cleaned;
}

function readStoredUser(): AuthUser | null {
  try {
    window.localStorage.removeItem('codelenz_auth_user');
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const [loading, setLoading] = useState(false);

  const persistUser = (nextUser: AuthUser | null) => {
    setUser(nextUser);
    try {
      if (nextUser) {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(nextUser));
      } else {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const login = async (
    email: string,
    _password: string,
    displayName?: string
  ): Promise<void> => {
    setLoading(true);
    try {
      await new Promise((r) => setTimeout(r, 250));
      const fallbackName = email.split('@')[0] || 'Developer';
      persistUser({
        id: 'usr_local_1',
        email,
        name: formatFriendlyName(displayName || fallbackName),
        provider: 'email',
      });
    } finally {
      setLoading(false);
    }
  };

  const signup = async (name: string, email: string, _password: string): Promise<void> => {
    setLoading(true);
    try {
      await new Promise((r) => setTimeout(r, 250));
      persistUser({
        id: 'usr_local_1',
        email,
        name: formatFriendlyName(name || email.split('@')[0] || 'Developer'),
        provider: 'email',
      });
    } finally {
      setLoading(false);
    }
  };

  const loginWithGithub = async (githubUsername: string): Promise<void> => {
    setLoading(true);
    try {
      await new Promise((r) => setTimeout(r, 250));
      const handle = formatFriendlyName(githubUsername);
      persistUser({
        id: 'usr_gh_1',
        email: `${handle}@users.noreply.github.com`,
        name: handle,
        provider: 'github',
      });
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    persistUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, loginWithGithub, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
