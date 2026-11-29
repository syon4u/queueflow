
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import PageLayout from '@/components/layout/PageLayout';
import SimpleAppointmentForm from '@/components/customer/SimpleAppointmentForm';
import AppointmentConfirmationDialog from '@/components/customer/AppointmentConfirmationDialog';
import { useCustomerAppointmentFlow } from '@/hooks/customer/useCustomerAppointmentFlow';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

const CustomerPage = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [receipt, setReceipt] = useState<{ appointment_id: string; confirmation_code: string } | null>(null);
  const { createAppointment, errorMessage } = useCustomerAppointmentFlow();

  /** Returns true only when the booking was actually created. */
  const handleAppointmentSubmit = async (customerData: CustomerAppointmentData): Promise<boolean> => {
    const result = await createAppointment(customerData);
    if (result) {
      setReceipt({ appointment_id: result.appointment_id, confirmation_code: result.confirmation_code });
      return true;
    }
    return false;
  };

  const handleConfirmationClose = (open: boolean) => {
    if (!open) {
      setReceipt(null);
      navigate('/');
    }
  };

  return (
    <PageLayout 
      headerTitle={t('public.booking.pageTitle')}
      headerSubtitle={t('public.booking.pageSubtitle')}
    >
      <div className="min-h-screen bg-pattern-bubbles bg-gradient-overlay-blue">
        <div className="container mx-auto px-4 py-8">
          <div className="flex justify-center">
            <SimpleAppointmentForm onSubmit={handleAppointmentSubmit} errorMessage={errorMessage} />
          </div>
        </div>
      </div>

      {receipt && (
        <AppointmentConfirmationDialog
          open={true}
          onOpenChange={handleConfirmationClose}
          confirmationCode={receipt.confirmation_code}
          appointmentId={receipt.appointment_id}
        />
      )}
    </PageLayout>
  );
};

export default CustomerPage;
