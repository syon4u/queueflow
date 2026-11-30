
import React from 'react';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calendar } from 'lucide-react';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

interface AppointmentPreferencesSectionProps {
  invalidId?: string;
  formData: CustomerAppointmentData;
  updateField: (field: keyof CustomerAppointmentData, value: string) => void;
}

const AppointmentPreferencesSection = ({ invalidId, formData, updateField }: AppointmentPreferencesSectionProps) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium flex items-center gap-2">
        <Calendar className="h-5 w-5" />
        {t('public.booking.preferences.title')}
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="preferredDate">{t('public.booking.preferences.preferredDate')}</Label>
          <Input
            id="preferredDate" aria-invalid={invalidId === 'preferredDate'} aria-describedby={invalidId === 'preferredDate' ? 'booking-error' : undefined}
            type="date"
            value={formData.preferredDate}
            onChange={(e) => updateField('preferredDate', e.target.value)}
            min={format(new Date(), 'yyyy-MM-dd')}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="preferredTime">{t('public.booking.preferences.preferredTime')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</Label>
          <Input
            id="preferredTime" aria-invalid={invalidId === 'preferredTime'} aria-describedby={invalidId === 'preferredTime' ? 'booking-error' : undefined}
            type="time"
            value={formData.preferredTime}
            onChange={(e) => updateField('preferredTime', e.target.value)}
            required
          />
        </div>
      </div>
    </div>
  );
};

export default AppointmentPreferencesSection;
