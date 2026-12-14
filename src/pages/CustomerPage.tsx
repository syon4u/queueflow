import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import PageLayout from '@/components/layout/PageLayout';
import SimpleAppointmentForm from '@/components/customer/SimpleAppointmentForm';
import AppointmentConfirmationDialog, { type BookingReceipt } from '@/components/customer/AppointmentConfirmationDialog';
import { useCustomerAppointmentFlow } from '@/hooks/customer/useCustomerAppointmentFlow';
import type { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';
import '@/styles/booking.css';

const CustomerPage = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const { createAppointment, errorMessage } = useCustomerAppointmentFlow();

  const handleAppointmentSubmit = async (customerData: CustomerAppointmentData): Promise<boolean> => {
    const result = await createAppointment(customerData);
    if (!result) return false;
    // Keep only the server-confirmed visit details needed by the receipt.
    const { appointment_id, confirmation_code, scheduled_time, location_id, location_name,
      location_address, service_id, service_name, service_duration } = result;
    setReceipt({ appointment_id, confirmation_code, scheduled_time, location_id, location_name,
      location_address, service_id, service_name, service_duration });
    return true;
  };

  const handleConfirmationClose = (open: boolean) => {
    if (!open) {
      setReceipt(null);
      navigate('/');
    }
  };

  return (
    <PageLayout className="booking-page">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-7 sm:py-12">
        <h1>{t('public.booking.pageTitle')}</h1>
        <p className="mt-2 mb-7 text-slate-600 dark:text-slate-300">{t('public.booking.pageSubtitle')}</p>
        <SimpleAppointmentForm onSubmit={handleAppointmentSubmit} errorMessage={errorMessage} />
      </div>
      {receipt && <AppointmentConfirmationDialog receipt={receipt} onOpenChange={handleConfirmationClose} />}
    </PageLayout>
  );
};

export default CustomerPage;
