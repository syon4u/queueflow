import type { QueueConnection } from '@/lib/queueRevisionFeed';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { customerName, findPublicAppointment, isInQueue, PublicAppointmentStatus, type LookupParams } from '@/lib/publicQueue';

interface QueueStatusData {
  appointment_id: string;
  status: PublicAppointmentStatus;
  position?: number;
  total_in_queue?: number;
  estimated_wait_time_minutes: number;
  current_wait_time_minutes: number;
  customer_name: string;
  service_id: string | null;
  service_description: string | null;
  service_name: string;
  location_name: string;
  scheduled_at: string;
  check_in_time?: string;
  ticket_number: string;
  confirmation_code: string;
  location_id: string;
  is_checked_in: boolean;
}

interface UseQueueStatusReturn {
  connection: QueueConnection;
  data: QueueStatusData | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export const useQueueStatus = (
  confirmationNumber?: string,
  lastName?: string,
  phone?: string
): UseQueueStatusReturn => {
  const [lookup, setLookup] = useState<LookupParams | null>(null);
  const { t } = useTranslation();
  const result = useQuery({
    queryKey: ['public-status', lookup],
    enabled: !!lookup,
    gcTime: 0,
    retry: false,
    refetchInterval: query => {
      const status = query.state.data?.status;
      return status === 'scheduled' || status === 'checked_in' || status === 'in_progress' ? 60000 : false;
    },
    queryFn: async (): Promise<QueueStatusData | null> => {
      if (!lookup) return null;
      const appointment = await findPublicAppointment(lookup);
      if (!appointment) return null;

      const currentWaitTime = appointment.check_in_time
        ? Math.floor((Date.now() - new Date(appointment.check_in_time).getTime()) / 60000)
        : 0;

      return {
        appointment_id: appointment.appointment_id,
        status: appointment.status,
        position: appointment.position ?? undefined,
        total_in_queue: appointment.total_in_queue,
        estimated_wait_time_minutes: appointment.estimated_wait_minutes,
        current_wait_time_minutes: Math.max(0, currentWaitTime),
        customer_name: customerName(appointment),
        service_id: appointment.service_id,
        service_description: appointment.service_description,
        service_name: appointment.service_name || t('public.status.errors.unknownService'),
        location_name: appointment.location_name || t('public.status.errors.mainOffice'),
        scheduled_at: appointment.scheduled_time,
        check_in_time: appointment.check_in_time || undefined,
        ticket_number: appointment.ticket_number,
        confirmation_code: appointment.confirmation_code,
        location_id: appointment.location_id || '',
        is_checked_in: isInQueue(appointment.status),
      };
    },
  });

  const site = result.data?.location_id;
  const connection = useQueueRefresh(!!site && ['scheduled', 'checked_in', 'in_progress'].includes(result.data?.status ?? ''), site, result.refetch);

  async function refetch() {
    const params = confirmationNumber ? { code: confirmationNumber.trim() } : { lastName: lastName?.trim(), phone: phone?.trim() };
    if (JSON.stringify(params) === JSON.stringify(lookup)) await result.refetch();
    else setLookup(params);
  }

  return {
    connection,
    data: result.data ?? null,
    isLoading: result.isLoading,
    error: result.error ? t('public.status.errors.fetchFailed')
      : result.isSuccess && !result.data ? t('public.status.errors.notFound') : null,
    refetch,
  };
};
