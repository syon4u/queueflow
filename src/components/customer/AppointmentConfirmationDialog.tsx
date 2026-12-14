import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Copy } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useVisitorServiceText } from '@/hooks/useVisitorServiceText';
import type { PublicAppointment } from '@/lib/publicQueue';
import { ScheduledArrivalQr } from './ScheduledArrivalQr';
import { VisitSummary } from './appointment-form/VisitSummary';
import { useBookingCopy } from './appointment-form/useBookingCopy';

export type BookingReceipt = Pick<PublicAppointment,
  'appointment_id' | 'confirmation_code' | 'scheduled_time' | 'location_id' | 'location_name' |
  'location_address' | 'service_id' | 'service_name' | 'service_duration'>;

interface AppointmentConfirmationDialogProps {
  onOpenChange: (open: boolean) => void;
  receipt: BookingReceipt;
}

const AppointmentConfirmationDialog = ({ onOpenChange, receipt }: AppointmentConfirmationDialogProps) => {
  const { t } = useTranslation();
  const copy = useBookingCopy();
  const textFor = useVisitorServiceText([receipt.service_id]);
  const [result, setResult] = useState<'copied' | 'manual' | null>(null);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(receipt.confirmation_code);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="booking-receipt max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl sm:max-w-lg bg-white text-slate-950">
        <DialogHeader>
          <CheckCircle aria-hidden="true" className="mx-auto h-9 w-9 text-teal-700" />
          <DialogTitle className="text-center">{t('public.booking.confirmation.title')}</DialogTitle>
          <DialogDescription className="text-center text-slate-700">
            {t('public.booking.confirmation.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-xl bg-slate-950 py-3 text-center text-white">
          <p className="text-sm text-slate-200">{t('public.booking.confirmation.codeLabel')}</p>
          <p className="select-all font-mono text-2xl font-bold tracking-wide">{receipt.confirmation_code}</p>
          <Button onClick={copyCode} variant="ghost" className="text-teal-200 hover:bg-slate-800 hover:text-white focus-visible:ring-white">
            <Copy aria-hidden="true" />{copy.copy}
          </Button>
          <p role="status" aria-live="polite" aria-atomic="true" className="px-3 text-sm">
            {result && copy[result]}
          </p>
        </div>
        <VisitSummary
          service={textFor(receipt.service_id, receipt.location_id)?.name ?? receipt.service_name}
          duration={receipt.service_duration}
          office={receipt.location_name}
          address={receipt.location_address}
          time={new Date(receipt.scheduled_time)}
        />
        <div className="flex flex-col items-center">
          <ScheduledArrivalQr appointmentId={receipt.appointment_id} />
          <p className="text-center text-sm text-slate-700">{t('public.booking.confirmation.keepCode')}</p>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} className="w-full bg-teal-800 hover:bg-teal-900">
            {t('public.booking.confirmation.gotIt')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AppointmentConfirmationDialog;
