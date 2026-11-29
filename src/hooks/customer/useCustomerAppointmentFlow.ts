
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicAppointment } from '@/lib/publicQueue';
import { useBookingRequest } from '@/hooks/useBookingRequest';
import { getNextBusinessDay } from '@/utils/businessHours';
import { CustomerAppointmentData } from './useSimpleAppointmentForm';

export const useCustomerAppointmentFlow = () => {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const bookingRequest = useBookingRequest('booking');
  const { t } = useTranslation();

  /** Books the appointment and returns its receipt, or null on failure (after toasting). */
  const createAppointment = async (customerData: CustomerAppointmentData): Promise<PublicAppointment | null> => {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const scheduledDateTime =
        customerData.preferredDate && customerData.preferredTime
          ? new Date(`${customerData.preferredDate}T${customerData.preferredTime}`)
          : getNextBusinessDay(new Date());

      const appointment = await bookingRequest.submit({
        firstName: customerData.firstName,
        lastName: customerData.lastName,
        phone: customerData.phone,
        email: customerData.email,
        serviceId: customerData.serviceId,
        locationId: customerData.locationId,
        scheduledTime: scheduledDateTime.toISOString(),
        reason: customerData.reasonForVisit,
        notes: customerData.additionalNotes,
      });

      return appointment;
    } catch (error) {
      const message = error instanceof Error ? error.message : t('public.booking.toast.createFailed');
      console.error('Appointment creation failed:', error);
      setErrorMessage(message);
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    createAppointment,
    errorMessage,
    isSubmitting,
  };
};
