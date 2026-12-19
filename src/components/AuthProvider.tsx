'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface ClientUser {
  id: string;
  username: string;
  email: string;
  role: 'user' | 'admin';
  createdAt?: string;
}

export interface ClientParticipation {
  id: string;
  giveawayId: string;
  giveawayTitle: string;
  giveawayStatus: 'active' | 'finished';
  prizeDetails: string;
  endDate: string | null;
  isWinner: boolean;
  winnerUsername: string | null;
  status: 'eligible' | 'flagged' | 'disqualified';
  joinedAt: string;
}

interface AuthContextValue {
  user: ClientUser | null;
  participations: ClientParticipation[];
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  participations: [],
  loading: true,
  refresh: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [participations, setParticipations] = useState<ClientParticipation[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!res.ok) {
        setUser(null);
        setParticipations([]);
        return;
      }
      const data = await res.json();
      setUser(data.user ?? null);
      setParticipations(Array.isArray(data.participations) ? data.participations : []);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setParticipations([]);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ user, participations, loading, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
