import { useQueueRefresh } from '@/hooks/useQueueRefresh';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { Customer } from './types';
import type { Database } from '@/integrations/supabase/types';

type DailyRow = Pick<Database['public']['Tables']['appointments']['Row'],
  'id' | 'status' | 'location_id' | 'check_in_time' | 'start_time' | 'created_at' | 'notes' | 'assigned_staff_id'> & {
    handoff_available: boolean; handoff_version: number;
    first_name: string | null; last_name: string | null; email: string | null; phone: string | null;
    service_name: string | null; duration: number | null;
  };

// Helper function to map appointment status to customer status
const mapAppointmentStatusToCustomerStatus = (appointmentStatus: string): Customer['status'] => {
  switch (appointmentStatus) {
    case 'checked_in':
      return 'waiting';
    case 'in_progress':
      return 'serving';
    case 'completed':
      return 'served';
    case 'no_show':
      return 'no_show';
    default:
      return 'waiting';
  }
};

export const useQueueData = () => {
  const { user, role } = useAuth();
  
  const enabled = !!user && ['staff', 'power_user', 'admin'].includes(role || '');
  const { data: appointmentsData, isError, refetch } = useQuery({
    queryKey: ['queue-appointments', user?.id],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('employee_daily_queue', {
        p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }).abortSignal(signal);
      if (error) throw error;
      if (!Array.isArray(data)) throw Error('Unexpected employee queue');
      const rows = data as unknown as DailyRow[];
      return rows.map(appointment => ({
        id: appointment.id,
        name: `${appointment.first_name || ''} ${appointment.last_name || ''}`.trim(),
        phone: appointment.phone,
        email: appointment.email,
        service: appointment.service_name || 'Unknown Service',
        serviceDuration: appointment.duration ?? 15,
        locationId: appointment.location_id,
        priority: 'normal' as const,
        status: mapAppointmentStatusToCustomerStatus(appointment.status),
        joinedAt: appointment.check_in_time ? new Date(appointment.check_in_time) : new Date(appointment.created_at),
        calledAt: appointment.start_time ? new Date(appointment.start_time) : undefined,
        notes: appointment.notes,
        handoffVersion: appointment.handoff_version,
        handoffAvailable: appointment.handoff_available,
        startedAt: appointment.start_time,
        assignedStaffId: appointment.assigned_staff_id
      }));
    },
    retry: false,
    refetchInterval: 60000,
    enabled
  });

  const queueConnection = useQueueRefresh(enabled, undefined, refetch);
  return { queueConnection, customers: appointmentsData ?? [], queueReady: !!appointmentsData && !isError, queueReadFailed: isError, refreshQueue: refetch };
};
