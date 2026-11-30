import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export function useStaffOffices() {
  const { user, roles } = useAuth();
  return useQuery({
    queryKey: ['staff-offices', user?.id],
    enabled: !!user && roles.some(role => role === 'staff' || role === 'admin'),
    retry: false,
    queryFn: async () => {
      const { data: ids, error } = await supabase.rpc('my_staff_office_ids');
      if (error) throw error;
      if (!ids?.length) return [];
      const result = await supabase.from('locations').select('id,name').in('id', ids).order('name');
      if (result.error) throw result.error;
      return result.data;
    },
  });
}
