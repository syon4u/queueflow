import { BookingFieldError, type BookingIssue } from './BookingFieldError';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useBookingCopy } from './useBookingCopy';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

interface AppointmentPreferencesSectionProps {
  issue?: BookingIssue;
  formData: CustomerAppointmentData;
  updateField: (field: keyof CustomerAppointmentData, value: string) => void;
}

const AppointmentPreferencesSection = ({ issue, formData, updateField }: AppointmentPreferencesSectionProps) => {
  const { t } = useTranslation();
  const copy = useBookingCopy();
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-medium flex items-center gap-2">
        {t('public.booking.preferences.title')}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="preferredDate">{t('public.booking.preferences.preferredDate')}</Label>
          <Input
            id="preferredDate" aria-invalid={issue?.id === 'preferredDate'} aria-describedby={issue?.id === 'preferredDate' ? 'booking-error' : undefined}
            type="date"
            value={formData.preferredDate}
            onChange={(e) => updateField('preferredDate', e.target.value)}
            min={format(new Date(), 'yyyy-MM-dd')}
            required
          />
          <BookingFieldError id="preferredDate" issue={issue} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="preferredTime">{t('public.booking.preferences.preferredTime')}</Label>
          <Input
            id="preferredTime" aria-invalid={issue?.id === 'preferredTime'} aria-describedby={issue?.id === 'preferredTime' ? 'booking-error' : 'booking-zone'}
            type="time"
            value={formData.preferredTime}
            onChange={(e) => updateField('preferredTime', e.target.value)}
            required
          />
          <BookingFieldError id="preferredTime" issue={issue} />
        </div>
      </div>
      <p id="booking-zone" className="text-sm text-slate-600 dark:text-slate-300">
        {copy.zone} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </p>
    </div>
  );
};

export default AppointmentPreferencesSection;
