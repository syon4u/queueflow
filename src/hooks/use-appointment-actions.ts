
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import type { Appointment } from '@/hooks/use-appointments';

export const useAppointmentActions = (onStatusChange?: () => void) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState<{ [key: string]: boolean }>({});
  
  const queries = useQueryClient();
  const applyAction = async (appointment: Appointment, action: string) => {
    const { id, status } = appointment;
    setIsLoading(prev => ({ ...prev, [id]: true }));
    try {
      const observed = status === 'scheduled' ? appointment.scheduled_time :
        status === 'checked_in' ? appointment.check_in_time ?? appointment.created_at : appointment.start_time;
      const { error } = await supabase.rpc('staff_apply_appointment_action', {
        p_id:id, p_action:action, p_expected_status:status, p_expected_time:observed,
      });
      if (error) throw error;
      toast({
        title: t('common.success'),
        description: t('appointments.statusUpdated'),
      });
    } catch (error) {
      console.error('Error updating appointment status:', error);
      toast({
        title: t('common.error'),
        description: t('appointments.statusUpdateError'),
        variant: 'destructive',
      });
    } finally {
      onStatusChange?.();
      void queries.invalidateQueries({queryKey:['queue-appointments']});
      setIsLoading(prev => ({ ...prev, [id]: false }));
    }
  };

  return {
    isLoading,
    applyAction
  };
};
