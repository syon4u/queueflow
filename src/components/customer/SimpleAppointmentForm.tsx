
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { User, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { useSimpleAppointmentForm, CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';
import PersonalInfoSection from './appointment-form/PersonalInfoSection';
import LocationServiceSection from './appointment-form/LocationServiceSection';
import AppointmentPreferencesSection from './appointment-form/AppointmentPreferencesSection';
import VisitDetailsSection from './appointment-form/VisitDetailsSection';
import { Spinner } from '@/components/ui/spinner';

interface SimpleAppointmentFormProps {
  errorMessage?: string | null;
  /** Resolve false (or throw) when the booking was not created; the caller has already shown the reason. */
  onSubmit: (customerInfo: CustomerAppointmentData) => Promise<boolean | void> | boolean | void;
}

const SimpleAppointmentForm = ({ onSubmit, errorMessage }: SimpleAppointmentFormProps) => {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [issue, setIssue] = useState<{ id: string; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  
  const {
    formData,
    updateField: updateValue,
    resetForm,
    validationIssue,
    locations,
    locationsLoading,
    locationsError,
    services,
    servicesLoading,
    servicesError
  } = useSimpleAppointmentForm();

  const updateField = (field: keyof CustomerAppointmentData, value: string) => {
    setIssue(null);
    updateValue(field, value);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const invalid = validationIssue();
    const native = e.currentTarget.querySelector<HTMLInputElement>('input:invalid');
    const requiredElement = invalid && document.getElementById(invalid.id);
    let field: typeof issue = invalid;
    if (native && native.id !== invalid?.id &&
        (!requiredElement || (native.compareDocumentPosition(requiredElement) & Node.DOCUMENT_POSITION_FOLLOWING))) {
      const message = native.type === 'email' ? t('public.kiosk.customer.validation.emailInvalid')
        : native.validity.rangeUnderflow ? t('public.booking.validation.pastDate') : native.validationMessage;
      field = { id: native.id, message };
    }
    if (field) {
      setIssue(field);
      document.getElementById(field.id)?.focus();
      return;
    }
    setIssue(null);
    setIsSubmitting(true);
    
    try {
      const created = await onSubmit(formData);
      if (created === false) {
        return;
      }
      resetForm();
    } catch (error) {
      console.error('SimpleAppointmentForm - Submission error:', error);
      toast({
        title: t('common.error'),
        description: t('public.booking.toast.submitError'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Show loading state while locations are being fetched
  if (locationsLoading) {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader className="text-left">
          <CardTitle className="flex items-center gap-2 text-left">
            <User className="h-5 w-5" />
            {t('public.booking.formTitle')}
          </CardTitle>
          <CardDescription className="text-left">
            {t('public.booking.loadingForm')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Spinner className="h-6 w-6" />
            <span className="ml-2 text-muted-foreground">{t('public.booking.loadingLocations')}</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Show error state if locations failed to load
  if (locationsError) {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader className="text-left">
          <CardTitle className="flex items-center gap-2 text-left">
            <User className="h-5 w-5" />
            {t('public.booking.formTitle')}
          </CardTitle>
          <CardDescription className="text-left">
            {t('public.booking.loadFailed')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              {t('public.booking.loadLocationsError', { error: locationsError })}
              <br />
              <Button 
                variant="outline" 
                size="sm" 
                className="mt-2"
                onClick={() => window.location.reload()}
              >
                {t('public.booking.retry')}
              </Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  // Show message if no locations are available
  if (!locations || locations.length === 0) {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader className="text-left">
          <CardTitle className="flex items-center gap-2 text-left">
            <User className="h-5 w-5" />
            {t('public.booking.formTitle')}
          </CardTitle>
          <CardDescription className="text-left">
            {t('public.booking.noLocations')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              {t('public.booking.noLocationsMessage')}
              <br />
              <Button 
                variant="outline" 
                size="sm" 
                className="mt-2"
                onClick={() => window.location.reload()}
              >
                {t('public.booking.refresh')}
              </Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }


  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader className="text-left">
        <CardTitle className="flex items-center gap-2 text-left">
          <User className="h-5 w-5" />
          {t('public.booking.formTitle')}
        </CardTitle>
        <CardDescription className="text-left">
          {t('public.booking.formDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="space-y-6">
          {issue && <p role="alert" id="booking-error" className="font-medium text-red-800">{issue.message}</p>}
          <PersonalInfoSection invalidId={issue?.id}
            formData={formData}
            updateField={updateField}
          />

          <LocationServiceSection invalidId={issue?.id}
            formData={formData}
            updateField={updateField}
            locations={locations}
            locationsLoading={locationsLoading}
            locationsError={locationsError}
            services={services}
            servicesLoading={servicesLoading}
            servicesError={servicesError}
          />

          <AppointmentPreferencesSection invalidId={issue?.id}
            formData={formData}
            updateField={updateField}
          />

          <VisitDetailsSection 
            formData={formData}
            updateField={updateField}
          />

          {errorMessage && <div role="alert" className="space-y-1 text-red-800">
            <p className="font-semibold">{t('public.booking.toast.bookingFailed')}</p>
            <p>{errorMessage}</p>
          </div>}
          <Button 
            type="submit" 
            className="w-full" 
            disabled={isSubmitting}
            size="lg"
          >
            {isSubmitting ? t('public.booking.submitting') : t('public.booking.submit')}
          </Button>
          
          <p className="text-sm text-muted-foreground text-center">
            {t('public.booking.requiredNote')}
          </p>
        </form>
      </CardContent>
    </Card>
  );
};

export default SimpleAppointmentForm;
