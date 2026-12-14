import { BookingFieldError, type BookingIssue } from './BookingFieldError';
import { useVisitorServiceText } from '@/hooks/useVisitorServiceText';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Globe } from 'lucide-react';
import { CustomerAppointmentData } from '@/hooks/customer/useSimpleAppointmentForm';

interface Location {
  id: string;
  name: string;
  address?: string;
}

interface Service {
  id: string;
  name: string;
  duration: number;
  description?: string;
  location_id?: string; // Now optional for global services
}

interface LocationServiceSectionProps {
  issue?: BookingIssue;
  formData: CustomerAppointmentData;
  updateField: (field: keyof CustomerAppointmentData, value: string) => void;
  locations: Location[];
  locationsLoading: boolean;
  locationsError: string | null;
  services: Service[];
  servicesLoading: boolean;
  servicesError: string | null;
}

const LocationServiceSection = ({ issue,
  formData, 
  updateField, 
  locations, 
  locationsLoading, 
  locationsError,
  services,
  servicesLoading,
  servicesError
}: LocationServiceSectionProps) => {
  const { t } = useTranslation();
  // A service name can have a global default and different durations/limits at
  // individual offices. Submit the ID governing the selected office.
  const selected = services.find(service => service.id === formData.serviceId);
  const textFor = useVisitorServiceText(services.map(service => service.id));
  const instructions = selected && (textFor(selected.id, selected.location_id)?.description ?? selected.description);
  const byName = new Map<string, Service>();
  for (const service of services) {
    if (!byName.has(service.name) || !service.location_id) byName.set(service.name, service);
  }
  const choices = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  function serviceAt(name: string, location: string) {
    return services.find(s => s.name === name && s.location_id === location) ??
      services.find(s => s.name === name && !s.location_id);
  }
  const filteredLocations = selected ? locations.filter(location => serviceAt(selected.name, location.id)) : [];
  function chooseService(name: string) {
    const match = serviceAt(name, formData.locationId);
    const choice = match ?? byName.get(name);
    if (!choice) return;
    if (!match) updateField('locationId', '');
    updateField('serviceId', choice.id);
  }
  function chooseLocation(id: string) {
    const match = selected && serviceAt(selected.name, id);
    if (!match) return;
    updateField('locationId', id);
    updateField('serviceId', match.id);
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-medium flex items-center gap-2">
        {t('public.booking.serviceLocation.title')}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="service">{t('public.booking.serviceLocation.service')}</Label>
          {servicesError && (
            <p className="text-sm text-red-600">{t('public.booking.serviceLocation.servicesError', { error: servicesError })}</p>
          )}
          <Select 
            value={selected?.name ?? ''}
            onValueChange={chooseService}
            disabled={servicesLoading}
          >
            <SelectTrigger id="service" aria-invalid={issue?.id === 'service'} aria-describedby={issue?.id === 'service' ? 'booking-error' : undefined} aria-required="true">
              <SelectValue placeholder={
                servicesLoading
                  ? t('public.booking.serviceLocation.loadingServices')
                  : t('public.booking.serviceLocation.selectService')
              } />
              {servicesLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {choices.map((choice) => {
                const service = serviceAt(choice.name, formData.locationId) ?? choice;
                const label = textFor(service.id, service.location_id)?.name ?? service.name;
                return (
                  <SelectItem key={choice.name} value={choice.name} textValue={label}>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span>{label}</span>
                        {!service.location_id && (
                          <Globe className="h-3 w-3 text-blue-500" />
                        )}
                      </div>
                      <span className="text-sm text-slate-600 dark:text-slate-300">
                        {t('public.booking.serviceLocation.minutes', { count: service.duration })}
                        {!service.location_id && (
                          <span className="ml-2 text-teal-800 dark:text-teal-300">{t('public.booking.serviceLocation.allLocations')}</span>
                        )}
                      </span>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <BookingFieldError id="service" issue={issue} />
          {instructions && <p className="text-sm text-slate-600 dark:text-slate-300">{instructions}</p>}
        </div>
        
        <div className="space-y-2">
          <Label htmlFor="location">{t('public.booking.serviceLocation.location')}</Label>
          {locationsError && (
            <p className="text-sm text-red-600">{t('public.booking.serviceLocation.locationsError', { error: locationsError })}</p>
          )}
          <Select 
            value={formData.locationId} 
            onValueChange={chooseLocation}
            disabled={locationsLoading || !formData.serviceId}
          >
            <SelectTrigger id="location" aria-invalid={issue?.id === 'location'} aria-describedby={issue?.id === 'location' ? 'booking-error' : undefined} aria-required="true">
              <SelectValue placeholder={
                locationsLoading
                  ? t('public.booking.serviceLocation.loadingLocations')
                  : !formData.serviceId
                    ? t('public.booking.serviceLocation.selectServiceFirst')
                    : filteredLocations.length === 0
                      ? t('public.booking.serviceLocation.noLocationsAvailable')
                      : t('public.booking.serviceLocation.selectLocation')
              } />
              {locationsLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {filteredLocations?.map((location) => (
                <SelectItem key={location.id} value={location.id}>
                  {location.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <BookingFieldError id="location" issue={issue} />
        </div>
      </div>
    </div>
  );
};

export default LocationServiceSection;
