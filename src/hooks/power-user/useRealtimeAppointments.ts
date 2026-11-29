
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';
import { supabase } from '@/integrations/supabase/client';

export const useRealtimeAppointments = () => {
  const queryClient = useQueryClient();

  useQueueRefresh(true, undefined, () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['power-user-stats'] }),
    queryClient.invalidateQueries({ queryKey: ['reports-analytics'] }),
    queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  ]));

  useEffect(() => {
    const channel = supabase.channel('power-user-administration')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customer_communications' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['sms-stats'] });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles'
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['power-user-administration'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
};
