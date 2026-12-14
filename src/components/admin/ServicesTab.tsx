
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ServiceTranslations } from './ServiceTranslations';
import { useToast } from '@/hooks/use-toast';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DataTable, Column } from './DataTable';

interface Service {
  id: string;
  name: string;
  description: string | null;
  duration: number;
  location_id: string | null;
}

interface ServiceFormData {
  name: string;
  description: string;
  duration: number;
  location_id: string;
}

export const ServicesTab: React.FC = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [formData, setFormData] = useState<ServiceFormData>({
    name: '',
    description: '',
    duration: 30,
    location_id: ''
  });
  // Compare against the office shown when the dialog opened, even after a
  // background refresh. A stale editor must not move a service back.
  const [editing, setEditing] = useState<Service | null>(null);

  // Two foreign keys can link services.location_id to locations. An embedded
  // join is ambiguous in PostgREST. Reuse the location picker data by ID.
  const serviceList = useQuery({
    queryKey: ['services', 'admin-list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('services')
        .select('id, name, description, duration, location_id');
      
      if (error) throw error;
      return data || [];
    }
  });

  // Fetch locations for select dropdown
  const locationList = useQuery({
    queryKey: ['locations', 'admin-service-picker'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('locations')
        .select('id, name');
      
      if (error) throw error;
      return data || [];
    }
  });

  // Create mutation
  const createMutation = useMutation({
    mutationFn: async (data: ServiceFormData) => {
      const { error } = await supabase
        .from('services')
        .insert([{ 
          name: data.name,
          description: data.description || null,
          duration: data.duration,
          location_id: data.location_id
        }]);
      
      if (error) throw error;
    },
    onSuccess: () => {
      // Close first so a second click cannot resubmit while the list refetches (F36).
      closeDialog();
      queryClient.invalidateQueries({ queryKey: ['services'] });
      toast({ title: "Success", description: "Service created successfully" });
    },
    onError: (error) => {
      toast({ 
        title: "Error", 
        description: `Failed to create service: ${error.message}`, 
        variant: "destructive" 
      });
    }
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async ({ data, original }: { data: ServiceFormData; original: Service }) => {
      const update = supabase
        .from('services')
        .update({ 
          name: data.name,
          description: data.description || null,
          duration: data.duration,
          location_id: data.location_id
        })
        .eq('id', original.id);
      const guarded = original.location_id === null
        ? update.is('location_id', null)
        : update.eq('location_id', original.location_id);
      const { error } = await guarded.select('id').single();
      if (error) throw error;
    },
    onSuccess: () => {
      // Close first so a second click cannot resubmit while the list refetches (F36).
      closeDialog();
      queryClient.invalidateQueries({ queryKey: ['services'] });
      toast({ title: "Success", description: "Service updated successfully" });
    },
    onError: (error) => {
      void serviceList.refetch();
      toast({
        title: "Error",
        description: `Failed to update service: ${error.message}`, 
        variant: "destructive" 
      });
    }
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('services')
        .delete()
        .eq('id', id)
        .select('id')
        .single();
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      toast({ title: "Success", description: "Service deleted successfully" });
    },
    onError: (error) => {
      toast({ 
        title: "Error", 
        description: `Failed to delete service: ${error.message}`, 
        variant: "destructive" 
      });
    }
  });

  const services = serviceList.data;
  const locations = locationList.data;
  const officeNames = new Map(locations?.map(({ id, name }) => [id, name]));
  const columns: Column<Service>[] = [
    { key: 'name', header: 'Name' },
    { 
      key: 'location_id', 
      header: 'Location',
      cell: (row) => row.location_id === null
        ? t('public.booking.serviceLocation.allLocations')
        : officeNames.get(row.location_id) || t('common.notAvailable')
    },
    { 
      key: 'duration', 
      header: 'Duration (min)',
      cell: (row) => `${row.duration} min`
    },
    { key: 'description', header: 'Description' }
  ];

  const handleAddClick = () => {
    // Set default location if available
    const defaultLocationId = locations && locations.length > 0 ? locations[0].id : '';
    
    setFormData({
      name: '',
      description: '',
      duration: 30,
      location_id: defaultLocationId
    });
    setEditing(null);
    setIsDialogOpen(true);
  };

  const handleEditClick = (service: Service) => {
    setFormData({
      name: service.name,
      description: service.description || '',
      duration: service.duration,
      location_id: service.location_id ?? ''
    });
    setEditing(service);
    setIsDialogOpen(true);
  };

  const handleDeleteClick = (service: Service) => {
    if (deleteMutation.isPending) return;
    if (window.confirm(`Are you sure you want to delete ${service.name}?`)) {
      deleteMutation.mutate(service.id);
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !formData.location_id) return;
    if (editing) {
      updateMutation.mutate({ data: formData, original: editing });
    } else {
      createMutation.mutate(formData);
    }
  };

  const closeDialog = () => {
    setIsDialogOpen(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ 
      ...prev, 
      [name]: name === 'duration' ? parseInt(value, 10) || 0 : value 
    }));
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Services</h1>
      
      {serviceList.isError || locationList.isError ? (
        <div role="alert" className="flex items-center gap-3">
          {t('common.error')} · {t(serviceList.isError ? 'admin.services' : 'admin.locations')}
          <Button variant="outline" disabled={serviceList.isFetching || locationList.isFetching}
            onClick={() => {
              if (serviceList.isError) void serviceList.refetch();
              if (locationList.isError) void locationList.refetch();
            }}>
            {t('common.refresh')}
          </Button>
        </div>
      ) : (
        <DataTable
          data={services || []}
          columns={columns}
          isLoading={serviceList.isLoading || locationList.isLoading}
          onAddClick={serviceList.isSuccess && locationList.isSuccess ? handleAddClick : undefined}
          onEditClick={handleEditClick}
          onDeleteClick={handleDeleteClick}
        />
      )}

      {/* Service Form Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Service' : 'Add New Service'}</DialogTitle>
          </DialogHeader>
          
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                />
              </div>
              
              <div className="grid gap-2">
                <Label htmlFor="location_id">Location</Label>
                <select
                  id="location_id"
                  name="location_id"
                  value={formData.location_id}
                  onChange={handleInputChange}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  required
                >
                  <option value="">
                    {editing?.location_id === null
                      ? t('public.booking.serviceLocation.allLocations')
                      : t('public.booking.serviceLocation.selectLocation')}
                  </option>
                  {locations?.map(location => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </div>
              
              <div className="grid gap-2">
                <Label htmlFor="duration">Duration (minutes)</Label>
                <Input
                  id="duration"
                  name="duration"
                  type="number"
                  min="1"
                  value={formData.duration}
                  onChange={handleInputChange}
                  required
                />
              </div>
              
              <div className="grid gap-2">
                <Label htmlFor="description">Description</Label>
                <Input
                  id="description"
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                />
              </div>
            </div>
            
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || !formData.location_id}>
                {isSaving ? 'Saving…' : editing ? 'Update' : 'Create'}
              </Button>
            </DialogFooter>
          </form>
          {editing && formData.location_id && editing.location_id === formData.location_id &&
            services?.some(service => service.id === editing.id && service.location_id === formData.location_id) &&
            <ServiceTranslations key={editing.id} serviceId={editing.id} officeId={formData.location_id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
};
