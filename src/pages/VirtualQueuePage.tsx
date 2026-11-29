import { QueueConnectionNotice } from '@/components/shared/queue/QueueConnectionNotice';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Clock, Users, MapPin, Phone, CheckCircle } from 'lucide-react';
import { VirtualQueueJoin } from '@/components/queue/VirtualQueueJoin';
import { VirtualQueueTicket, type TicketData } from '@/components/queue/VirtualQueueTicket';
import { useQuery } from '@tanstack/react-query';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';
import { checkInPublicAppointment, findPublicAppointment, cancelPublicAppointment } from '@/lib/publicQueue';
import { toast } from '@/components/ui/use-toast';

const VirtualQueuePage = () => {
  const { t } = useTranslation();
  const [ticketData, setTicketData] = useState<TicketData | null>(null);
  const { data: current, refetch } = useQuery({
    queryKey: ['virtual-ticket', ticketData?.id],
    queryFn: () => findPublicAppointment({ appointmentId: ticketData!.id }),
    enabled: !!ticketData,
    refetchInterval: 60000,
  });
  const connection = useQueueRefresh(!!current?.location_id, current?.location_id ?? undefined, refetch);
  const handleLeaveQueue = async () => {
    if (!ticketData) return;
    try {
      await cancelPublicAppointment(ticketData.id, ticketData.confirmationCode);
      await refetch();
    } catch (error) {
      toast({ title: t('common.error'), description: error instanceof Error ? error.message : t('public.errors.cancelFailed'), variant: 'destructive' });
    }
  };

  const handleCheckIn = async () => {
    if (!ticketData?.id) return;
    try {
      const checkedIn = await checkInPublicAppointment(ticketData.id, ticketData.confirmationCode);
      await refetch();
      toast({
        title: t('public.virtualQueue.checkedInTitle'),
        description: checkedIn.position
          ? t('public.virtualQueue.checkedInWithPosition', { position: checkedIn.position, minutes: checkedIn.estimated_wait_minutes })
          : t('public.virtualQueue.checkedInNoPosition'),
      });
    } catch (error) {
      toast({
        title: t('public.virtualQueue.checkInFailed'),
        description: error instanceof Error ? error.message : t('public.virtualQueue.checkInFallback'),
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <QueueConnectionNotice connection={connection} />
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold text-gray-900">{t('public.virtualQueue.title')}</h1>
          <p className="text-gray-600">{t('public.virtualQueue.subtitle')}</p>
        </div>

        {!ticketData ? (
          <VirtualQueueJoin onJoinSuccess={setTicketData} />
        ) : (
          <div className="space-y-6">
            {ticketData && (
              <VirtualQueueTicket 
                ticketData={current ? { ...ticketData, status: current.status, position: current.position ?? 0, estimatedWait: current.estimated_wait_minutes } : ticketData}
                onCheckIn={handleCheckIn}
              />
            )}
            {current?.status === 'checked_in' && (
              <Button variant="outline" onClick={handleLeaveQueue}>{t('public.virtualQueue.tracker.leave')}</Button>
            )}
          </div>
        )}

        {/* Features Section */}
        <div className="grid md:grid-cols-3 gap-6">
          <Card>
            <CardHeader className="text-center">
              <Phone className="h-8 w-8 text-blue-600 mx-auto mb-2" />
              <CardTitle className="text-lg">{t('public.virtualQueue.features.sms.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 text-center">
                {t('public.virtualQueue.features.sms.description')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="text-center">
              <MapPin className="h-8 w-8 text-green-600 mx-auto mb-2" />
              <CardTitle className="text-lg">{t('public.virtualQueue.features.location.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 text-center">
                {t('public.virtualQueue.features.location.description')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="text-center">
              <Clock className="h-8 w-8 text-purple-600 mx-auto mb-2" />
              <CardTitle className="text-lg">{t('public.virtualQueue.features.tracking.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 text-center">
                {t('public.virtualQueue.features.tracking.description')}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default VirtualQueuePage;
