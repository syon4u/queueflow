
import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useStaffOffices } from '@/hooks/useStaffOffices';
import { useRetryableBooking } from '@/hooks/useBookingRequest';
import { bookingInstant } from '@/utils/businessHours';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';

interface CreateAppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface AppointmentFormData {
  customerId: string;
  serviceId: string;
  locationId: string;
  scheduledDate?: string;
  scheduledTime: string;
  reasonForVisit: string;
  notes: string;
}

export const CreateAppointmentDialog: React.FC<CreateAppointmentDialogProps> = ({
  open,
  onOpenChange
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [customerSearch, setCustomerSearch] = useState('');
  const [formData, setFormData] = useState<AppointmentFormData>({
    customerId: '',
    serviceId: '',
    locationId: '',
    scheduledTime: '',
    reasonForVisit: '',
    notes: ''
  });

  // Fetch customers for search
  const { data: customers } = useQuery({
    queryKey: ['staff-booking-customers', user?.id, customerSearch],
    queryFn: async () => {
      if (!customerSearch || customerSearch.length < 2) return [];
      
      const { data, error } = await supabase
        .from('customers')
        .select('id,first_name,last_name,email')
        .or(['first_name','last_name','email'].map(column => column + '.ilike.' + JSON.stringify('%' + customerSearch + '%')).join(','))
        .limit(10);
      
      if (error) throw error;
      return data || [];
    },
    enabled: open && customerSearch.length >= 2 && !formData.customerId
  });

  // Fetch services
  const { data: services } = useQuery({
    queryKey: ['services'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('services')
        .select('*');
      
      if (error) throw error;
      return data || [];
    }
  });

  const { data: locations, isError: officesFailed, refetch: refreshOffices } = useStaffOffices();

  const booking = useRetryableBooking('staff:' + user?.id, async (data: AppointmentFormData, id) => {
    const scheduled = bookingInstant(data.scheduledDate, data.scheduledTime);
    if (!scheduled) throw Error('Invalid local booking time');
    const { error } = await supabase.rpc('staff_book_existing_customer', {
      p_id:id, p_customer:data.customerId, p_service:data.serviceId, p_location:data.locationId,
      p_time:scheduled.toISOString(), p_reason:data.reasonForVisit || null, p_notes:data.notes || null,
    });
    if (error) throw error;
  });
  const createMutation = useMutation({
    mutationFn: booking.submit,
    onSuccess: () => {
      void queryClient.invalidateQueries({queryKey:['staff-appointments']});
      void queryClient.invalidateQueries({queryKey:['app-appointments']});
      void queryClient.invalidateQueries({queryKey:['appointments']});
      toast({
        title: t('common.success'),
        description: t('appointments.created'),
      });
      onOpenChange(false);
      setFormData({
        customerId: '',
        serviceId: '',
        locationId: '',
        scheduledTime: '',
        reasonForVisit: '',
        notes: ''
      });
      setCustomerSearch('');
    },
    onError: (error) => {
      toast({
        title: t('common.error'),
        description: error?.message === 'Outside office booking hours' ? t('admin.calendar.bookingClosed')
          : error?.message === 'Invalid local booking time' ? t('admin.calendar.invalidTime') : t('appointments.createError'),
        variant: 'destructive',
      });
      console.error('Error creating appointment:', error);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  const serviceOffice = services?.find(service => service.id === formData.serviceId)?.location_id;
  const selectedCustomer = customers?.find(c => c.id === formData.customerId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('appointments.createNew')}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Customer Search */}
          <div className="space-y-2">
            <Label htmlFor="customer-search">{t('appointments.customer')}</Label>
            <Input
              id="customer-search"
              placeholder={t('appointments.searchCustomer')}
              value={customerSearch}
              onChange={(e) => { setCustomerSearch(e.target.value); setFormData(prev => ({...prev,customerId:''})); }}
            />
            {!formData.customerId && customers && customers.length > 0 && (
              <div className="border rounded-md max-h-32 overflow-y-auto">
                {customers.map((customer) => {
                  const selectCustomer = () => {
                    setFormData(prev => ({ ...prev, customerId: customer.id }));
                    setCustomerSearch(`${customer.first_name} ${customer.last_name}`);
                  };
                  return (
                    <div
                      key={customer.id}
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "p-2 cursor-pointer hover:bg-muted",
                        formData.customerId === customer.id && "bg-muted"
                      )}
                      onClick={selectCustomer}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectCustomer();
                        }
                      }}
                    >
                      <div className="font-medium">{customer.first_name} {customer.last_name}</div>
                      <div className="text-sm text-muted-foreground">{customer.email}</div>
                    </div>
                  );
                })}
              </div>
            )}
            {selectedCustomer && (
              <div className="p-2 bg-muted rounded-md">
                <div className="font-medium">{selectedCustomer.first_name} {selectedCustomer.last_name}</div>
                <div className="text-sm text-muted-foreground">{selectedCustomer.email}</div>
              </div>
            )}
          </div>

          {/* Service Selection */}
          <div className="space-y-2">
            <Label htmlFor="staff-book-service">{t('appointments.service')}</Label>
            <Select
              value={formData.serviceId}
              onValueChange={(value) => setFormData(prev => ({ ...prev, serviceId: value }))}
            >
              <SelectTrigger id="staff-book-service">
                <SelectValue placeholder={t('appointments.selectService')} />
              </SelectTrigger>
              <SelectContent>
                {services?.filter(service => service.is_active && locations?.some(office => !service.location_id || service.location_id === office.id) && (!formData.locationId || !service.location_id || service.location_id === formData.locationId)).map((service) => (
                  <SelectItem key={service.id} value={service.id}>
                    {service.name} ({service.duration} min)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Location Selection */}
          <div className="space-y-2">
            {officesFailed && <p role="alert">{t('staff.officeLoadFailed')}</p>}
            <Label htmlFor="staff-book-location">{t('appointments.location')}</Label>
            <Select
              onOpenChange={open => { if (open) void refreshOffices(); }}
              value={formData.locationId}
              onValueChange={(value) => setFormData(prev => ({ ...prev, locationId: value }))}
            >
              <SelectTrigger id="staff-book-location">
                <SelectValue placeholder={t('appointments.selectLocation')} />
              </SelectTrigger>
              <SelectContent>
                {locations?.filter(location => !serviceOffice || serviceOffice === location.id).map((location) => (
                  <SelectItem key={location.id} value={location.id}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Date Selection */}
          <div className="space-y-2">
            <Label htmlFor="staff-book-date">{t('appointments.date')}</Label>
            <Input id="staff-book-date" type="date" min={format(new Date(),'yyyy-MM-dd')}
              value={formData.scheduledDate ?? ''} required
              onChange={event => setFormData(prev => ({...prev, scheduledDate:event.target.value}))} />
          </div>

          {/* Time Selection */}
          <div className="space-y-2">
            <Label htmlFor="time">{t('appointments.time')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</Label>
            <Input
              id="time"
              type="time"
              value={formData.scheduledTime}
              onChange={(e) => setFormData(prev => ({ ...prev, scheduledTime: e.target.value }))}
              required
            />
          </div>

          {/* Reason for Visit */}
          <div className="space-y-2">
            <Label htmlFor="reason">{t('appointments.reasonForVisit')}</Label>
            <Input
              id="reason"
              value={formData.reasonForVisit}
              onChange={(e) => setFormData(prev => ({ ...prev, reasonForVisit: e.target.value }))}
              placeholder={t('appointments.reasonPlaceholder')}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">{t('appointments.notes')}</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
              placeholder={t('appointments.notesPlaceholder')}
              rows={3}
            />
          </div>

          {createMutation.isError && <p role="alert">{t('appointments.createError')}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button 
              type="submit" 
              disabled={createMutation.isPending || !formData.customerId || !formData.serviceId || !formData.locationId || !formData.scheduledDate || !formData.scheduledTime}
            >
              {createMutation.isPending ? t('common.creating') : t('appointments.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
