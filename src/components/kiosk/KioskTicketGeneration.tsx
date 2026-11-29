import { QueueConnectionNotice } from '@/components/shared/queue/QueueConnectionNotice';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle, Printer, QrCode, Home, MapPin, Clock, User } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { findPublicAppointment } from '@/lib/publicQueue';
import QRCode from 'qrcode';

interface KioskTicketGenerationProps {
  appointmentId: string;
  confirmationCode: string;
  customerData: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string;
  };
  locationId: string;
  onStartOver: () => void;
}

export const KioskTicketGeneration: React.FC<KioskTicketGenerationProps> = ({
  appointmentId,
  confirmationCode,
  customerData,
  locationId,
  onStartOver,
}) => {
  const { t, i18n } = useTranslation();
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [deadline, setDeadline] = useState(() => Date.now() + 30000);
  const [countdown, setCountdown] = useState(30);
  const [extensions, setExtensions] = useState(0);
  const [printFailed, setPrintFailed] = useState(false);
  const extendTime = () => {
    setCountdown(30);
    setDeadline(Date.now() + 30000);
  };

  // Generate QR code
  useEffect(() => {
    const generateQRCode = async () => {
      try {
        const trackingUrl = new URL(import.meta.env.BASE_URL + 'mobile-queue', window.location.origin);
        trackingUrl.searchParams.set('appointment', appointmentId);
        const url = await QRCode.toDataURL(trackingUrl.href, {
          width: 200,
          margin: 2,
        });
        setQrCodeUrl(url);
      } catch (error) {
        console.error('Error generating QR code:', error);
      }
    };

    generateQRCode();
  }, [appointmentId]);

  useEffect(() => {
    const refresh = setInterval(() => setCountdown(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    const reset = setTimeout(onStartOver, Math.max(0, deadline - Date.now()));
    return () => { clearInterval(refresh); clearTimeout(reset); };
  }, [deadline, onStartOver]);

  // Appointment details + live queue position (one public RPC, refreshed while the ticket is shown)
  const { data: appointment, isError, refetch } = useQuery({
    queryKey: ['kiosk-appointment', appointmentId],
    queryFn: () => findPublicAppointment({ appointmentId }),
    refetchInterval: 60000,
    retry: false,
    gcTime: 0, // Drop the shared kiosk’s receipt as soon as the ticket closes.
  });

  const connection = useQueueRefresh(!!locationId, locationId, refetch);

  const appointmentDetails = appointment
    ? {
        locations: { name: appointment.location_name, address: appointment.location_address },
        services: { name: appointment.service_name, duration: appointment.service_duration },
      }
    : undefined;
  const queuePosition = appointment?.position;

  const handlePrint = () => {
    setPrintFailed(false);
    try { window.print(); } catch { setPrintFailed(true); }
    finally { extendTime(); }
  };

  const ticketId = appointment?.ticket_number ?? appointmentId.slice(-8).toUpperCase();

  return (
    <div className="max-w-4xl mx-auto">
      {/* Success Message */}
      <QueueConnectionNotice connection={connection} />
      <div className="print:hidden bg-gradient-to-r from-green-50 to-emerald-50 border-2 border-green-200 rounded-3xl p-8 mb-8 shadow-xl">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center shadow-lg">
            <CheckCircle className="h-10 w-10 text-white" />
          </div>
          <div>
            <h3 aria-describedby="kiosk-reset-notice" className="text-3xl font-bold text-green-800 mb-2">
              {t('public.kiosk.ticket.successTitle')}
            </h3>
            <p className="text-xl text-green-700">
              {t('public.kiosk.ticket.successDescription')}
            </p>
          </div>
        </div>
      </div>

      <p id="kiosk-reset-notice" className="mb-4 text-center print:hidden">{t('public.kiosk.ticket.resetNotice')}</p>
      <p role="status" aria-atomic="true" className="sr-only print:hidden">
        {extensions > 0 && <span key={extensions}>{t('public.kiosk.ticket.extended')}</span>}
      </p>
      {printFailed && <p role="alert">{t('public.kiosk.ticket.printFailed')}</p>}
      {isError && <div className="p-3 print:hidden">
        <p role="alert">{t('public.kiosk.ticket.detailsFailed')}</p>
        <Button variant="outline" onClick={() => { extendTime(); void refetch(); }}>{t('public.booking.retry')}</Button>
      </div>}
      {/* Ticket Display */}
      <Card className="print:shadow-none shadow-2xl border-2 border-gray-200 rounded-3xl overflow-hidden">
        <CardContent className="p-0">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white p-8 text-center print:bg-none print:text-black">
            <h2 className="text-4xl font-bold mb-4">
              {t('public.kiosk.ticket.header')}
            </h2>
            <div className="text-7xl font-mono font-bold mb-4">
              #{ticketId}
            </div>
            <p className="text-xl opacity-90">
              {t('public.lookup.confirmation')}: {confirmationCode}
            </p>
            <p>
              {t('public.kiosk.ticket.keep')}
            </p>
          </div>

          {/* Content */}
          <div className="p-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
              {/* Customer Info Tile */}
              <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-2xl p-6 border-2 border-blue-200">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl flex items-center justify-center">
                    <User className="h-6 w-6 text-white" />
                  </div>
                  <h4 className="text-xl font-bold text-gray-800">{t('public.kiosk.ticket.customer')}</h4>
                </div>
                <p className="text-2xl font-bold text-gray-900 mb-2">
                  {customerData.firstName} {customerData.lastName}
                </p>
                <p className="text-lg text-gray-700">{customerData.phone}</p>
              </div>

              {/* Location Info Tile */}
              <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 rounded-2xl p-6 border-2 border-emerald-200">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-emerald-700 rounded-xl flex items-center justify-center">
                    <MapPin className="h-6 w-6 text-white" />
                  </div>
                  <h4 className="text-xl font-bold text-gray-800">{t('public.kiosk.ticket.location')}</h4>
                </div>
                <p className="text-xl font-bold text-gray-900">
                  {appointmentDetails?.locations?.name}
                </p>
              </div>

              {/* Service Info Tile */}
              <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-2xl p-6 border-2 border-purple-200">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-purple-700 rounded-xl flex items-center justify-center">
                    <Clock className="h-6 w-6 text-white" />
                  </div>
                  <h4 className="text-xl font-bold text-gray-800">{t('public.kiosk.ticket.service')}</h4>
                </div>
                <p className="text-xl font-bold text-gray-900 mb-2">
                  {appointmentDetails?.services?.name}
                </p>
                <p className="text-lg text-gray-700">
                  {t('public.kiosk.ticket.estimatedMinutes', { minutes: appointmentDetails?.services?.duration ?? '' })}
                </p>
              </div>

              {/* Queue Position Tile */}
              <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-2xl p-6 border-2 border-orange-200">
                <h4 className="text-xl font-bold text-gray-800 mb-4 text-center">{t('public.kiosk.ticket.queuePosition')}</h4>
                <div role="status" aria-atomic="true" className="text-center">
                  <span className="sr-only">{t('public.kiosk.ticket.queuePosition')} </span>
                  <div className="text-6xl font-bold text-orange-600 mb-2">
                    {queuePosition != null ? `#${queuePosition}` : '—'}
                  </div>
                  {appointment && <p className="text-lg text-gray-700">{
                    queuePosition != null
                      ? t('public.status.waitApprox', { minutes: appointment.estimated_wait_minutes })
                      : t(`public.statusLabels.${appointment.status}`)
                  }</p>}
                </div>
              </div>
            </div>

            {/* QR Code Section */}
            {qrCodeUrl && (
              <div className="text-center mb-8">
                <div className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl p-6 border-2 border-gray-200 inline-block">
                  <h4 className="text-xl font-bold text-gray-800 mb-4">{t('public.kiosk.ticket.qrCode')}</h4>
                  <img 
                    src={qrCodeUrl} 
                    alt={t('public.kiosk.ticket.qrAlt')} 
                    className="mx-auto border-2 border-gray-300 rounded-lg"
                  />
                  <p className="text-sm text-gray-600 mt-3">
                    {t('public.kiosk.ticket.scanToCheck')}
                  </p>
                </div>
              </div>
            )}

            <div className="text-center text-lg text-gray-600 mb-6 bg-gray-50 rounded-xl p-4">
              {appointment?.check_in_time && <p>{t('public.kiosk.ticket.checkInTime', {
                time: new Date(appointment.check_in_time).toLocaleString(i18n.language),
              })}</p>}
            </div>

            <div className="border-t-2 border-gray-200 pt-6 text-center">
              <p className="text-lg text-gray-700 mb-2 font-medium">
                {t('public.kiosk.ticket.stayNote')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <div className="flex justify-center gap-6 mt-8 print:hidden">
        <Button 
          variant="outline" 
          onClick={handlePrint} 
          className="flex items-center gap-3 px-8 py-4 text-xl border-2 border-gray-300 hover:border-blue-400 hover:bg-blue-50 rounded-2xl shadow-lg"
        >
          <Printer className="h-6 w-6" />
          {t('public.kiosk.ticket.print')}
        </Button>
        
        <Button variant="outline" onClick={() => { extendTime(); setExtensions(count => count + 1); }}>
          {t('public.kiosk.ticket.moreTime')}
        </Button>
        <Button
          onClick={onStartOver} 
          className="flex items-center gap-3 px-8 py-4 text-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 rounded-2xl shadow-lg"
        >
          <Home className="h-6 w-6" />
          {t('public.kiosk.ticket.finish')} <span aria-hidden="true">({countdown}s)</span>
        </Button>
      </div>
    </div>
  );
};
