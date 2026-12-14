import { useLayoutEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowRight, CalendarCheck, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useSimpleAppointmentForm, type CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';
import { useVisitorServiceText } from '@/hooks/useVisitorServiceText';
import { bookingInstant } from '@/utils/businessHours';
import PersonalInfoSection from './appointment-form/PersonalInfoSection';
import LocationServiceSection from './appointment-form/LocationServiceSection';
import AppointmentPreferencesSection from './appointment-form/AppointmentPreferencesSection';
import VisitDetailsSection from './appointment-form/VisitDetailsSection';
import { VisitSummary } from './appointment-form/VisitSummary';
import { useBookingCopy } from './appointment-form/useBookingCopy';
import type { BookingIssue } from './appointment-form/BookingFieldError';

interface SimpleAppointmentFormProps {
  errorMessage?: string | null;
  onSubmit: (customerInfo: CustomerAppointmentData) => Promise<boolean | void> | boolean | void;
}

const SimpleAppointmentForm = ({ onSubmit, errorMessage }: SimpleAppointmentFormProps) => {
  const { t } = useTranslation();
  const copy = useBookingCopy();
  const client = useQueryClient();
  const [issue, setIssue] = useState<BookingIssue>();
  const [failed, setFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const {
    formData, updateField: updateValue, resetForm, validationIssue,
    locations, locationsLoading, locationsError, services, servicesLoading, servicesError,
  } = useSimpleAppointmentForm();

  const textFor = useVisitorServiceText(services.map(service => service.id));
  const selected = services.find(service => service.id === formData.serviceId);
  const office = locations.find(location => location.id === formData.locationId);
  const time = bookingInstant(formData.preferredDate, formData.preferredTime);

  // Make the linked explanation available to assistive technology before focus moves.
  useLayoutEffect(() => {
    if (!issue) return;
    const control = document.getElementById(issue.id);
    // Finish the scroll before a keyboard user opens an anchored menu.
    control?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    control?.focus({ preventScroll: true });
  }, [issue]);

  const updateField = (field: keyof CustomerAppointmentData, value: string) => {
    setIssue(undefined);
    setFailed(false);
    updateValue(field, value);
  };

  const retryCatalog = async () => {
    setRetrying(true);
    try {
      await Promise.all([
        client.refetchQueries({ queryKey: ['locations', 'standard'], exact: true }),
        client.refetchQueries({ queryKey: ['services', 'standard', undefined], exact: true }),
      ]);
    } finally {
      setRetrying(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setFailed(false);
    const invalid = validationIssue();
    const native = event.currentTarget.querySelector<HTMLInputElement>('input:invalid');
    const requiredElement = invalid && document.getElementById(invalid.id);
    let field: BookingIssue | null = invalid;
    if (native && native.id !== invalid?.id &&
        (!requiredElement || (native.compareDocumentPosition(requiredElement) & Node.DOCUMENT_POSITION_FOLLOWING))) {
      const message = native.type === 'email' ? t('public.kiosk.customer.validation.emailInvalid')
        : native.validity.rangeUnderflow ? t('public.booking.validation.pastDate') : native.validationMessage;
      field = { id: native.id, message };
    }
    if (!field && !selected) field = { id: 'service', message: t('public.booking.validation.serviceRequired') };
    if (!field && !office) field = { id: 'location', message: t('public.booking.validation.locationRequired') };
    if (!field && !time) field = { id: 'preferredTime', message: t('admin.calendar.invalidTime') };
    if (field) {
      setIssue(field);
      return;
    }
    setIssue(undefined);
    setIsSubmitting(true);
    try {
      if (await onSubmit(formData) === false) setFailed(true);
      else resetForm();
    } catch {
      setFailed(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (locationsLoading || servicesLoading || retrying) {
    return (
      <div role="status" className="booking-card flex items-center justify-center gap-3">
        <Spinner aria-hidden="true" className="h-6 w-6" />{t('public.booking.loadingForm')}
      </div>
    );
  }

  if (locationsError || servicesError || !locations.length || !services.length) {
    const message = locationsError || servicesError
      ? t('public.booking.loadFailed')
      : !locations.length ? t('public.booking.noLocationsMessage') : copy.unavailable;
    return (
      <div className="booking-card space-y-4">
        <p role="alert" className="flex items-center gap-2"><AlertCircle aria-hidden="true" />{message}</p>
        <Button type="button" onClick={retryCatalog} className="bg-teal-800 hover:bg-teal-900">
          <RefreshCw aria-hidden="true" />{t('public.booking.retry')}
        </Button>
      </div>
    );
  }

  const fields = { formData, updateField, issue };
  return (
    <form noValidate onSubmit={handleSubmit} className="booking-form grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <fieldset disabled={isSubmitting} className="booking-card min-w-0">
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-300">{copy.required}</p>
        <PersonalInfoSection {...fields} />
        <LocationServiceSection
          {...fields}
          locations={locations}
          locationsLoading={locationsLoading}
          locationsError={locationsError}
          services={services}
          servicesLoading={servicesLoading}
          servicesError={servicesError}
        />
        <AppointmentPreferencesSection {...fields} />
        <VisitDetailsSection formData={formData} updateField={updateField} />
      </fieldset>

      <section aria-labelledby="booking-summary-title" className="booking-review booking-card min-w-0">
        <div className="booking-review-content">
          <h2 id="booking-summary-title" className="mb-5 flex items-center gap-3">
            <CalendarCheck className="text-teal-200" aria-hidden="true" />{copy.summary}
          </h2>
          <VisitSummary
            service={textFor(selected?.id, selected?.location_id)?.name ?? selected?.name}
            duration={office && selected?.duration}
            office={office?.name}
            address={office?.address}
            time={time}
          />
        </div>
        <div className="space-y-4 p-5 sm:p-6">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{copy.next}</p>
          {failed && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
              <p className="font-semibold">{copy.unconfirmed}</p>
              <p>{errorMessage || t('public.booking.toast.submitError')}</p>
            </div>
          )}
          <Button type="submit" disabled={isSubmitting} size="lg"
            className="h-auto min-h-12 w-full whitespace-normal rounded-xl bg-teal-800 px-4 hover:bg-teal-900">
            {isSubmitting ? t('public.booking.submitting') : t('public.booking.submit')}
            {isSubmitting ? <Spinner aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
          </Button>
        </div>
      </section>
    </form>
  );
};

export default SimpleAppointmentForm;
