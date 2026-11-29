
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocations } from '@/hooks/appointment-form/useLocations';
import { useServices } from '@/hooks/appointment-form/useServices';

export interface CustomerAppointmentData {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  locationId: string;
  serviceId: string;
  preferredDate: string;
  preferredTime: string;
  reasonForVisit: string;
  additionalNotes: string;
}

export const useSimpleAppointmentForm = () => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<CustomerAppointmentData>({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    locationId: '',
    serviceId: '',
    preferredDate: '',
    preferredTime: '',
    reasonForVisit: '',
    additionalNotes: '',
  });

  // Use existing hooks with proper typing
  const { 
    data: locations, 
    isLoading: locationsLoading, 
    error: locationsError 
  } = useLocations(false); // The public booking RPC accepts configured location IDs.

  const { 
    data: services, 
    isLoading: servicesLoading, 
    error: servicesError 
  } = useServices();

  const updateField = (field: keyof CustomerAppointmentData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const resetForm = () => {
    setFormData({
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      locationId: '',
      serviceId: '',
      preferredDate: '',
      preferredTime: '',
      reasonForVisit: '',
      additionalNotes: '',
    });
  };

  const validationIssue = () => {
    const required = [
      ['firstName', 'firstName', 'firstNameRequired'], ['lastName', 'lastName', 'lastNameRequired'],
      ['phone', 'phone', 'phoneRequired'], ['serviceId', 'service', 'serviceRequired'],
      ['locationId', 'location', 'locationRequired'], ['preferredDate', 'preferredDate', 'dateRequired'],
      ['preferredTime', 'preferredTime', 'timeRequired'],
    ] as const;
    for (const [field, id, key] of required) {
      if (!formData[field].trim()) return { id, message: t('public.booking.validation.' + key) };
      if (field === 'phone' && formData.phone.replace(/\D/g, '').length < 7) {
        return {id, message:t('public.kiosk.customer.validation.phoneInvalid')};
      }
    }
    return null;
  };
  const validateForm = () => validationIssue()?.message ?? null;

  return {
    formData,
    updateField,
    resetForm,
    validateForm,
    validationIssue,
    locations,
    services,
    locationsLoading,
    servicesLoading,
    locationsError,
    servicesError,
  };
};
