import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { consoleApi, errorStatus } from '@/lib/api';

export type ConsoleMe = { id: string; email: string; role: 'owner' | 'operator' | 'viewer' };

type AuthState = {
  session: Session | null;
  me: ConsoleMe | null;
  loading: boolean;
  denied: string | null;
  /** Falha ao falar com o servidor (não é falta de acesso): mostra "Tentar de novo". */
  offline: string | null;
  retry: () => void;
  signOut: () => Promise<void>;
  can: (roles: ConsoleMe['role'][]) => boolean;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<ConsoleMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (!s) { setMe(null); setLoading(false); } });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    consoleApi<{ me: ConsoleMe }>('me')
      .then((r) => { setMe(r.me); setDenied(null); setOffline(null); })
      .catch((e) => {
        setMe(null);
        // 401/403: o login não vale para o Console. Qualquer outra falha é de conexão: a pessoa continua logada.
        if ([401, 403].includes(errorStatus(e))) { setDenied((e as Error).message); setOffline(null); }
        else { setOffline((e as Error).message); setDenied(null); }
      })
      .finally(() => setLoading(false));
    // Só busca de novo quando muda a pessoa (não a cada renovação do token) ou ao tentar de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, attempt]);

  const value: AuthState = {
    session, me, loading, denied, offline,
    retry: () => setAttempt((n) => n + 1),
    signOut: async () => { await supabase.auth.signOut(); },
    can: (roles) => !!me && roles.includes(me.role),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fora do AuthProvider');
  return v;
}
