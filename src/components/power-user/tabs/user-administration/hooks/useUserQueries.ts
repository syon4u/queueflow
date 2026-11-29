import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const pageSize = 25;

export function useUserQueries(search: string, role: string, page: number) {
  return useQuery({
    queryKey: ['power-user-administration', search, role, page],
    queryFn: async () => {
      // One base row per account. Filtering the invoker view by one role also
      // returns one row per account on both supported assignment schemas.
      const columns = 'id, email, first_name, last_name, status';
      const source = role === 'all'
        ? supabase.from('profiles').select(columns)
        : supabase.from('user_profiles').select(columns).eq('role', role);
      if (search) source.ilike('email', '%' + search.replace(/[\\%_]/g, '\\$&') + '%');
      const { data, error } = await source.order('id').range(page * pageSize, (page + 1) * pageSize);
      if (error) throw error;
      const accounts = data.slice(0, pageSize);
      const assignments = new Map<string, string[]>();
      if (accounts.length) {
        const { data: rows, error } = await supabase.from('user_roles').select('user_id, role')
          .in('user_id', accounts.map(account => account.id));
        if (error) throw error;
        for (const row of rows) {
          const roles = assignments.get(row.user_id) ?? [];
          roles.push(row.role);
          assignments.set(row.user_id, roles);
        }
      }
      return {
        users: accounts.map(account => ({ ...account, roles: assignments.get(account.id)?.sort() ?? [] })),
        hasNext: data.length > pageSize,
      };
    },
  });
}
