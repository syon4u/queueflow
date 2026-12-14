import { BookingFieldError, type BookingIssue } from './BookingFieldError';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

interface PersonalInfoSectionProps {
  issue?: BookingIssue;
  formData: CustomerAppointmentData;
  updateField: (field: keyof CustomerAppointmentData, value: string) => void;
}

const PersonalInfoSection = ({ issue, formData, updateField }: PersonalInfoSectionProps) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-medium">{t('public.booking.personal.title')}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="firstName">{t('public.booking.personal.firstName')}</Label>
          <Input
            id="firstName" autoComplete="given-name" aria-invalid={issue?.id === 'firstName'} aria-describedby={issue?.id === 'firstName' ? 'booking-error' : undefined}
            value={formData.firstName}
            onChange={(e) => updateField('firstName', e.target.value)}
            placeholder={t('public.booking.personal.firstNamePlaceholder')}
            required
          />
          <BookingFieldError id="firstName" issue={issue} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="lastName">{t('public.booking.personal.lastName')}</Label>
          <Input
            id="lastName" autoComplete="family-name" aria-invalid={issue?.id === 'lastName'} aria-describedby={issue?.id === 'lastName' ? 'booking-error' : undefined}
            value={formData.lastName}
            onChange={(e) => updateField('lastName', e.target.value)}
            placeholder={t('public.booking.personal.lastNamePlaceholder')}
            required
          />
          <BookingFieldError id="lastName" issue={issue} />
        </div>
      </div>
      
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="phone">{t('public.booking.personal.phone')}</Label>
          <Input
            id="phone" autoComplete="tel" aria-invalid={issue?.id === 'phone'} aria-describedby={issue?.id === 'phone' ? 'booking-error' : undefined}
            type="tel"
            value={formData.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            placeholder="(555) 123-4567"
            required
          />
          <BookingFieldError id="phone" issue={issue} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">{t('public.booking.personal.email')}</Label>
          <Input
            id="email" autoComplete="email" aria-invalid={issue?.id === 'email'} aria-describedby={issue?.id === 'email' ? 'booking-error' : undefined}
            type="email"
            value={formData.email}
            onChange={(e) => updateField('email', e.target.value)}
            placeholder="your.email@example.com"
          />
          <BookingFieldError id="email" issue={issue} />
        </div>
      </div>
    </div>
  );
};

export default PersonalInfoSection;
