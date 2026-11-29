
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

interface PersonalInfoSectionProps {
  invalidId?: string;
  formData: CustomerAppointmentData;
  updateField: (field: keyof CustomerAppointmentData, value: string) => void;
}

const PersonalInfoSection = ({ invalidId, formData, updateField }: PersonalInfoSectionProps) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium">{t('public.booking.personal.title')}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="firstName">{t('public.booking.personal.firstName')}</Label>
          <Input
            id="firstName" aria-invalid={invalidId === 'firstName'} aria-describedby={invalidId === 'firstName' ? 'booking-error' : undefined}
            value={formData.firstName}
            onChange={(e) => updateField('firstName', e.target.value)}
            placeholder={t('public.booking.personal.firstNamePlaceholder')}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="lastName">{t('public.booking.personal.lastName')}</Label>
          <Input
            id="lastName" aria-invalid={invalidId === 'lastName'} aria-describedby={invalidId === 'lastName' ? 'booking-error' : undefined}
            value={formData.lastName}
            onChange={(e) => updateField('lastName', e.target.value)}
            placeholder={t('public.booking.personal.lastNamePlaceholder')}
            required
          />
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="phone">{t('public.booking.personal.phone')}</Label>
          <Input
            id="phone" aria-invalid={invalidId === 'phone'} aria-describedby={invalidId === 'phone' ? 'booking-error' : undefined}
            type="tel"
            value={formData.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            placeholder="(555) 123-4567"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">{t('public.booking.personal.email')}</Label>
          <Input
            id="email" aria-invalid={invalidId === 'email'} aria-describedby={invalidId === 'email' ? 'booking-error' : undefined}
            type="email"
            value={formData.email}
            onChange={(e) => updateField('email', e.target.value)}
            placeholder="your.email@example.com"
          />
        </div>
      </div>
    </div>
  );
};

export default PersonalInfoSection;
