
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { UserRoleType } from '@/types/auth';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: UserRoleType | null;
  roles: UserRoleType[];
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: unknown }>;
  signUp: (email: string, password: string, userData?: Record<string, unknown>) => Promise<{ error?: unknown; confirmationRequired?: boolean }>;
  signInWithGoogle: () => Promise<{ error?: unknown }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const roleOrder: UserRoleType[] = ['admin', 'power_user', 'staff', 'manager', 'customer'];

async function fetchRoles(): Promise<UserRoleType[]> {
  const { data, error } = await supabase.rpc('current_account_roles');
  if (error) throw error;
  const assigned = roleOrder.filter(role => data?.includes(role));
  return assigned.length ? assigned : ['customer'];
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<UserRoleType[]>([]);
  const role = roles[0] ?? null;
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);

  useEffect(() => {
    let cache: { id: string; pending: Promise<UserRoleType[]> } | undefined;
    let receivedEvent = false;
    let active = true;
    const apply = (next: Session | null, refresh = false) => {
      if (!active) return;
      const version = ++generation.current;
      const id = next?.user.id;
      setSession(next);
      setUser(next?.user ?? null);
      if (!id) {
        cache = undefined;
        setRoles([]);
        setLoading(false);
        return;
      }
      if (cache?.id !== id || refresh) {
        setRoles([]);
        setLoading(true);
        // Leave the auth callback before starting another Supabase request.
        cache = { id, pending: new Promise<void>(resolve => setTimeout(resolve, 0)).then(fetchRoles) };
      }
      cache.pending.then(assigned => {
        if (version === generation.current) setRoles(assigned);
      }).catch(() => {
        if (version === generation.current) {
          cache = undefined;
          setRoles([]);
        }
      }).finally(() => { if (version === generation.current) setLoading(false); });
    };
    let pendingLookup = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      const refresh = receivedEvent && event === 'TOKEN_REFRESHED';
      receivedEvent = true;
      apply(next, refresh && !!cache && !pendingLookup);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!receivedEvent) apply(data.session);
    }).catch(() => { if (!receivedEvent) apply(null); }).finally(() => { pendingLookup = false; });
    return () => { active = false; ++generation.current; subscription.unsubscribe(); };
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      return { error };
    } catch (error) {
      return { error };
    }
  };

  const signUp = async (email: string, password: string, userData?: Record<string, unknown>) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: userData,
          emailRedirectTo: new URL(import.meta.env.BASE_URL + 'auth', window.location.origin).href
        }
      });
      return { error, confirmationRequired: !error && !data.session };
    } catch (error) {
      return { error };
    }
  };

  const signInWithGoogle = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: new URL(import.meta.env.BASE_URL + 'auth', window.location.origin).href
        }
      });
      return { error };
    } catch (error) {
      return { error };
    }
  };

  const signOut = async () => {
    try {
      setLoading(true);
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      ++generation.current;
      setUser(null);
      setSession(null);
      setRoles([]);
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      setLoading(false);
    }
  };

  const value = {
    user,
    session,
    role,
    roles,
    loading,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
  };


  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Minimal auth context for components that don't need full auth
export const MinimalAuthContext = createContext<{ user: User | null; role: UserRoleType | null }>({
  user: null,
  role: null,
});

export const useMinimalAuth = () => {
  return useContext(MinimalAuthContext);
};
