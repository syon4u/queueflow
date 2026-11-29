
import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrivalForm, ArrivalTicket } from '@/components/kiosk/KioskScheduledArrival';
import { arriveAtKiosk, type KioskArrival } from '@/lib/publicQueue';
import { KioskHeader } from '@/components/kiosk/KioskHeader';
import { KioskServiceSelector } from '@/components/kiosk/KioskServiceSelector';
import { KioskLocationSelector } from '@/components/kiosk/KioskLocationSelector';
import { KioskTicketGeneration } from '@/components/kiosk/KioskTicketGeneration';
import { KioskCustomerForm } from '@/components/kiosk/KioskCustomerForm';
import { Button } from '@/components/ui/button';
import { useBookingRequest } from '@/hooks/useBookingRequest';
import { useAppData } from '@/hooks/useAppData';

export type KioskStep = 'location' | 'service' | 'customer' | 'ticket' | 'arrival' | 'arrived';

interface KioskState {
  step: KioskStep;
  selectedLocation: string | null;
  selectedService: string | null;
  customerData: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string;
  } | null;
  appointmentId: string | null;
  confirmationCode?: string;
  arrival?: KioskArrival;
}

const KioskPage = () => {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const bookingRequest = useBookingRequest('kiosk');
  const { t } = useTranslation();
  const { locations, services, isLoading, error: catalogError, refetch } = useAppData({ appointments: false });
  const requestInFlight = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [kioskState, setKioskState] = useState<KioskState>({
    step: 'location',
    selectedLocation: null,
    selectedService: null,
    customerData: null,
    appointmentId: null,
  });

  const catalogStep = kioskState.step === 'location' || kioskState.step === 'service';
  const showCatalogError = catalogStep && !!catalogError;
  const stepPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (kioskState.step === 'arrival') {
      stepPanel.current?.querySelector('input')?.focus();
      return;
    }
    const heading = stepPanel.current?.querySelector<HTMLElement>('h2,h3');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [kioskState.step, isLoading, showCatalogError]);

  // Filter services by selected location
  const localServices = services.filter(service => service.location_id === kioskState.selectedLocation);
  const localNames = new Set(localServices.map(service => service.name));
  const availableServices = services.filter(service => service.location_id === kioskState.selectedLocation ||
    (service.location_id == null && !localNames.has(service.name)));

  // Filter open locations
  const openLocations = locations.filter(
    location => location.queue_status === 'open'
  );

  const handleLocationSelect = (locationId: string) => {
    setKioskState(prev => ({
      ...prev,
      selectedLocation: locationId,
      step: 'service',
    }));
  };

  const handleServiceSelect = (serviceId: string) => {
    setKioskState(prev => ({
      ...prev,
      selectedService: serviceId,
      step: 'customer',
    }));
  };

  const handleCustomerSubmit = async (customerData: KioskState['customerData']) => {
    if (requestInFlight.current) return;
    if (!customerData || !kioskState.selectedLocation || !kioskState.selectedService) {
      setSubmitError(t('public.kiosk.toast.missingInfo'));
      return;
    }

    // Guard synchronously: two submit events can arrive before React re-renders.
    requestInFlight.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      // Walk-in: create (or reuse) the customer and join the queue right away.
      const appointment = await bookingRequest.submit({
        firstName: customerData.firstName,
        lastName: customerData.lastName,
        phone: customerData.phone,
        email: customerData.email,
        serviceId: kioskState.selectedService,
        locationId: kioskState.selectedLocation,
        reason: 'Walk-in service',
        checkIn: true,
      });

      setKioskState(prev => ({
        ...prev,
        customerData,
        appointmentId: appointment.appointment_id,
        confirmationCode: appointment.confirmation_code,
        step: 'ticket',
      }));

    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('public.kiosk.toast.createFailed'));
    } finally {
      requestInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const handleArrival = async (receipt: string) => {
    if (requestInFlight.current || !kioskState.selectedLocation) return;
    requestInFlight.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const arrival = await arriveAtKiosk(kioskState.selectedLocation, receipt);
      setKioskState(prev => ({ ...prev, arrival, step: 'arrived' }));
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t('public.kiosk.arrival.noMatch'));
    } finally {
      requestInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const handleStartOver = () => {
    if (requestInFlight.current) return;
    bookingRequest.reset();
    setSubmitError(null);
    setKioskState({
      step: 'location',
      selectedLocation: null,
      selectedService: null,
      customerData: null,
      appointmentId: null,
    });
  };

  if (catalogStep && isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 p-6">
        <div className="max-w-6xl mx-auto">
          <div role="status" className="flex justify-center items-center h-64">
            <span className="sr-only">{t('common.loading')}</span>
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 p-6">
      <div className="max-w-6xl mx-auto">
        <KioskHeader 
          currentStep={kioskState.step}
          onStartOver={handleStartOver}
          startOverDisabled={isSubmitting}
        />
        
        <div className="mt-10" ref={stepPanel}>
          {showCatalogError && <section className="space-y-4 rounded-xl bg-white p-8">
            <h2 role="alert" className="text-2xl font-bold">{t('public.kiosk.catalogFailed')}</h2>
            <Button onClick={refetch}>{t('public.booking.retry')}</Button>
          </section>}
          {!showCatalogError && kioskState.step === 'location' && (
            <KioskLocationSelector
              locations={openLocations}
              onLocationSelect={handleLocationSelect}
            />
          )}
          
          {!showCatalogError && kioskState.step === 'service' && (
            <div className="space-y-4">
              <Button onClick={() => setKioskState(prev => ({ ...prev, step: 'arrival' }))}>
                {t('public.kiosk.arrival.action')}
              </Button>
              <KioskServiceSelector
                services={availableServices}
                onServiceSelect={handleServiceSelect}
                onBack={() => setKioskState(prev => ({ ...prev, step: 'location' }))}
              />
            </div>
          )}
          
          {kioskState.step === 'arrival' && <ArrivalForm
            office={locations.find(location => location.id === kioskState.selectedLocation)?.name ?? ''}
            busy={isSubmitting} error={submitError} onSubmit={handleArrival}
          />}
          {kioskState.step === 'arrived' && kioskState.arrival && (
            <ArrivalTicket ticket={kioskState.arrival} onStartOver={handleStartOver} />
          )}
          {kioskState.step === 'customer' && (
            <KioskCustomerForm
              submitError={submitError}
              onSubmit={handleCustomerSubmit}
              isSubmitting={isSubmitting}
              onBack={() => {
                if (!requestInFlight.current) {
                  setSubmitError(null);
                  setKioskState(prev => ({ ...prev, step: 'service' }));
                }
              }}
            />
          )}
          
          {kioskState.step === 'ticket' && kioskState.appointmentId && (
            <KioskTicketGeneration
              appointmentId={kioskState.appointmentId}
              confirmationCode={kioskState.confirmationCode!}
              customerData={kioskState.customerData!}
              locationId={kioskState.selectedLocation!}
              onStartOver={handleStartOver}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default KioskPage;
