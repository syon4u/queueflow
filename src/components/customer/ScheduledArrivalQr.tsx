import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { scheduledArrivalReceipt } from '@/lib/publicQueue';

export function ScheduledArrivalQr({ appointmentId }: { appointmentId: string }) {
  const { t } = useTranslation();
  const image = useQuery({
    queryKey: ['scheduled-arrival-qr', appointmentId],
    queryFn: async () => {
      const payload = await scheduledArrivalReceipt(appointmentId);
      return (await import('qrcode')).default.toDataURL(payload, {width: 200, margin: 4});
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  return <div className="text-center text-sm">
    {image.data && <img src={image.data} width={200} height={200} className="mx-auto"
      alt={t('public.kiosk.arrival.qrAlt')} />}
    <p>{t(image.isError ? 'public.kiosk.arrival.qrFailed' : 'public.kiosk.arrival.qrHint')}</p>
  </div>;
}
