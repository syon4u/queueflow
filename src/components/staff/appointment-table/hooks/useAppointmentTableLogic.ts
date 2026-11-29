import { useState } from 'react';
import { addDays, startOfDay } from 'date-fns';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';
import { supabase } from '@/integrations/supabase/client';
import { useAppointmentActions } from '@/hooks/use-appointment-actions';
import type { Appointment, AppointmentStatus } from '@/hooks/use-appointments';
import type { AppointmentFilterOptions } from '@/components/staff/AppointmentFilters';

const emptyCounts = { scheduled: 0, checked_in: 0, in_progress: 0, completed: 0, cancelled: 0, no_show: 0 };

export function useAppointmentTableLogic() {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<AppointmentFilterOptions>({});
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const first = filters.dateRange?.from;
  const last = filters.dateRange?.to ?? first;
  const args = {
    p_page: page,
    p_name: filters.customerName?.trim() || null,
    p_service: filters.service?.trim() || null,
    p_status: filters.status || null,
    p_from: first ? startOfDay(first).toISOString() : null,
    p_until: last ? addDays(startOfDay(last), 1).toISOString() : null,
  };

  const query = useQuery({
    queryKey: ['staff-appointments', user?.id, args],
    enabled: !!user,
    retry: false,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('staff_appointment_page', args);
      if (error) throw error;
      if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.rows) ||
          typeof data.page !== 'number' || typeof data.total !== 'number' || !data.counts || typeof data.counts !== 'object') {
        throw Error('Unexpected appointment page');
      }

      return {
        rows: data.rows as unknown as Appointment[],
        total: data.total,
        page: data.page,
        counts: { ...emptyCounts, ...data.counts as Partial<Record<AppointmentStatus, number>> },
      };
    },
  });

  useQueueRefresh(!!user, undefined, query.refetch);
  const { applyAction } = useAppointmentActions(query.refetch);

  function handleAction(action: string, id: string) {
    if (action === 'survey_completed') {
      void query.refetch();
      return;
    }
    const row = query.data?.rows.find(appointment => appointment.id === id);
    if (row) void applyAction(row, action);
  }

  function handleFiltersChange(next: AppointmentFilterOptions) {
    setFilters(next);
    setPage(0);
  }

  return {
    appointments: query.data?.rows ?? [],
    statusCounts: query.data?.counts,
    total: query.data?.total ?? 0,
    page: query.data?.page ?? 0,
    setPage,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    handleAction,
    handleFiltersChange,
    createDialogOpen,
    setCreateDialogOpen,
    showFilters,
    setShowFilters,
  };
}
