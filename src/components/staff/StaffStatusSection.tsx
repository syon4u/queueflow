
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Activity, Clock, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { useMyStaffShift } from '@/hooks/use-staff-availability';
import StaffBreakDialog from './StaffBreakDialog';

interface StaffStatusSectionProps {
  onStatusChange: () => void;
}

const StaffStatusSection: React.FC<StaffStatusSectionProps> = ({ onStatusChange }) => {
  const { user } = useAuth();
  const queries = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();
  const shift = useMyStaffShift();
  const [saving, setSaving] = useState(false);
  const statusLabel = {
    available: 'staff.statusActive', on_break: 'staff.statusOnBreak',
    in_meeting: 'staff.availability.in_meeting', unavailable: 'staff.statusInactive',
  }[shift.status];
  const [showBreakDialog, setShowBreakDialog] = useState(false);
  
  const handleStatusChange = async (newStatus: 'available' | 'unavailable') => {
    if (!user || saving) return;
    setSaving(true);
    
    try {
      const { error } = await supabase.rpc('set_my_staff_availability', {
        p_status: newStatus,
      });
      if (error) throw error;
      
      await queries.invalidateQueries({queryKey:['staff-availability', user.id]});
      onStatusChange();
      
      toast({
        title: t('staff.statusUpdated'),
        description: t('staff.statusUpdatedDescription', { status: t('staff.availability.' + newStatus) })
      });
    } catch (error) {
      console.error('Error updating staff status:', error);
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: t('staff.statusUpdateError')
      });
    } finally {
      setSaving(false);
    }
  };
  
  if (shift.isError) return <div role="alert">
    <p>{t('staff.statusFetchError')}</p>
    <Button variant="outline" onClick={() => shift.refetch()}>{t('public.booking.retry')}</Button>
  </div>;
  if (!shift.isSuccess) return <p role="status">{t('common.loading')}</p>;

  return (
    <div className="bg-white rounded-lg border p-4 self-start">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg font-medium mb-1">{t('staff.yourStatus')}</h2>
          <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className={`h-2 w-2 rounded-full ${
              shift.status === 'available' ? 'bg-green-500' :
              shift.status === 'on_break' ? 'bg-amber-500' : 'bg-gray-400'
            }`}></div>
            {t(statusLabel)}
            
          </div>
        </div>
        
        <div className="flex flex-wrap gap-3">
          {shift.status !== 'available' && (
            <Button 
              variant="default" 
              size="sm"
              disabled={saving}
              onClick={() => handleStatusChange('available')}
            >
              <Activity className="mr-2 h-4 w-4" />
              {t('staff.setActive')}
            </Button>
          )}
          
          {shift.status === 'available' && (
            <Button 
              variant="outline" 
              size="sm"
              disabled={saving}
              onClick={() => setShowBreakDialog(true)}
            >
              <Clock className="mr-2 h-4 w-4" />
              {t('staff.takeBreak')}
            </Button>
          )}
          
          {shift.status !== 'unavailable' && (
            <Button 
              variant="outline" 
              size="sm"
              disabled={saving}
              onClick={() => handleStatusChange('unavailable')}
            >
              <XCircle className="mr-2 h-4 w-4" />
              {t('staff.setInactive')}
            </Button>
          )}
        </div>
      </div>
      
      {/* Staff Break Dialog */}
      <StaffBreakDialog
        open={showBreakDialog}
        onOpenChange={setShowBreakDialog}
        onBreakStatusChange={onStatusChange}
      />
    </div>
  );
};

export default StaffStatusSection;
