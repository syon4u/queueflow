
import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';

export interface UserData {
  id: string;
  email: string;
  role: string;
  created_at?: string;
  last_sign_in_at?: string;
}

export const useUserManagement = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const { data: users = [], isLoading, error } = useQuery({
    queryKey: ['admin-users-with-roles'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_users_with_roles');
      if (error) throw error;
      const accounts = new Map<string, UserData>();
      for (const row of data ?? []) {
        const existing = accounts.get(row.id);
        if (existing) existing.role += ', ' + row.role;
        else accounts.set(row.id, { ...row });
      }
      return Array.from(accounts.values());
    },
    retry: false,
  });
  const term = searchQuery.trim().toLowerCase();
  const filtered = users.filter(account => (account.email + ' ' + account.role).toLowerCase().includes(term));
  return { users: filtered, isLoading, error, searchQuery, setSearchQuery };
};
