import { QueueConnectionNotice } from '@/components/shared/queue/QueueConnectionNotice';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';

import React, { useState, useEffect, useRef } from 'react';
import { useVisitorServiceText } from '@/hooks/useVisitorServiceText';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { MobileQueueTracker } from '@/components/mobile/MobileQueueTracker';
import { MobileQueueNotifications } from '@/components/mobile/MobileQueueNotifications';
import { MobileQueueProgress } from '@/components/mobile/MobileQueueProgress';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { useQuery } from '@tanstack/react-query';
import { findPublicAppointment } from '@/lib/publicQueue';

const MobileQueuePage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { t } = useTranslation();
  const preferenceKey = 'queueflow-device-alerts';
  const [alerts, setAlerts] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === 'on'; } catch { return false; }
  });
  const [activeTab, setActiveTab] = useState('position');
  
  // Get appointment ID from URL params
  const appointmentId = searchParams.get('appointment');
  
  // Live position for the progress tab (the Position tab has its own tracker).
  const { data: appointment, refetch } = useQuery({
    queryKey: ['mobile-queue-appointment', appointmentId],
    queryFn: () => findPublicAppointment({ appointmentId: appointmentId! }),
    enabled: !!appointmentId,
    refetchInterval: 60000,
  });
  const connection = useQueueRefresh(!!appointment?.location_id, appointment?.location_id ?? undefined, refetch);
  const textFor = useVisitorServiceText([appointment?.service_id]);
  const serviceName = textFor(appointment?.service_id, appointment?.location_id)?.name ?? appointment?.service_name;
  const progressData = {
    currentPosition: appointment?.position ?? 0,
    totalInQueue: appointment?.total_in_queue ?? 0,
    estimatedWaitTime: appointment?.estimated_wait_minutes ?? 0,
    averageServiceTime: appointment?.service_duration ?? 15,
  };

  useEffect(() => {
    if (!appointmentId) {
      toast({
        title: t('public.mobileQueue.noAppointmentTitle'),
        description: t('public.mobileQueue.noAppointmentToast'),
        variant: 'destructive',
      });
      return;
    }
  }, [appointmentId, toast, t]);

  const previous = useRef(appointment);
  useEffect(() => {
    const last = previous.current;
    previous.current = appointment;
    if (!alerts || !appointment || last?.appointment_id !== appointment.appointment_id) return;
    if (last.status !== appointment.status || last.position !== appointment.position) {
      toast({
        title: t('public.statusLabels.' + appointment.status),
        description: appointment.position ? t('public.signage.position', {position:appointment.position}) : serviceName,
      });
    }
  }, [alerts, appointment, serviceName, toast, t]);

  const changeAlerts = (enabled: boolean) => {
    setAlerts(enabled);
    try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); }
    catch { toast({ title: t('public.mobileQueue.temporaryPreference') }); }
  };

  if (!appointmentId) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-100 p-4">
        <div className="max-w-md mx-auto pt-20">
          <Card>
            <CardContent className="p-8 text-center">
              <h2 className="text-xl font-semibold text-red-800 mb-4">
                {t('public.mobileQueue.noAppointmentTitle')}
              </h2>
              <p className="text-red-600 mb-6">
                {t('public.mobileQueue.noAppointmentDescription')}
              </p>
              <Button onClick={() => navigate('/')} variant="outline">
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t('public.mobileQueue.goHome')}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <QueueConnectionNotice connection={connection} />
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Mobile Tab Navigation */}
        <div className="bg-white border-b sticky top-0 z-10">
          <div className="max-w-md mx-auto">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="position" className="text-xs">
                {t('public.mobileQueue.tabs.position')}
              </TabsTrigger>
              <TabsTrigger value="progress" className="text-xs">
                {t('public.mobileQueue.tabs.progress')}
              </TabsTrigger>
              <TabsTrigger value="settings" aria-label={t('common.settings')} className="text-xs">
                <Settings className="h-4 w-4" />
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        {/* Tab Content */}
        <TabsContent value="position" className="mt-0">
          <MobileQueueTracker key={appointmentId}
            appointmentId={appointmentId}
            onSettings={() => setActiveTab('settings')}
          />
        </TabsContent>

        <TabsContent value="progress" className="mt-0">
          <div className="max-w-md mx-auto p-4">
            {appointment?.position && appointment.status === 'checked_in' ? <MobileQueueProgress
              currentPosition={progressData.currentPosition}
              totalInQueue={progressData.totalInQueue}
              estimatedWaitTime={progressData.estimatedWaitTime}
              serviceDuration={progressData.averageServiceTime}
            /> : <Card><CardContent className="p-4" role="status">{appointment
              ? t('public.statusLabels.' + appointment.status)
              : t('public.mobileQueue.tracker.notFound')}</CardContent></Card>}
          </div>
        </TabsContent>

        <TabsContent value="settings" className="mt-0">
          <div className="max-w-md mx-auto p-4">
            <MobileQueueNotifications
              enabled={alerts} onChange={changeAlerts}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default MobileQueuePage;
