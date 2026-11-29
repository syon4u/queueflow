import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { BREAK_TYPES } from '@/components/staff/performance/constants';

export function useStaffBreak(onBreakStatusChange: () => void) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const queries = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [breakType, setBreakType] = useState('short');
  const [customDuration, setCustomDuration] = useState(15);
  // Get duration based on break type
  const getDuration = () => {
    if (breakType === 'custom') return customDuration;
    const selectedBreak = BREAK_TYPES.find(b => b.value === breakType);
    return selectedBreak?.duration || 15;
  };

  // Handle taking a break
  const handleTakeBreak = async () => {
    if (!user) return false;
    
    setIsSubmitting(true);
    try {
      const duration = getDuration();
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Invalid duration');
      const { error } = await supabase.from('profiles').update({
        status: 'break', availability_status: 'on_break', unavailable_since: new Date().toISOString(),
        unavailable_reason: t('staff.breakStartedDescription', { duration }),
      }).eq('id', user.id).select('id').single();
      if (error) throw error;
      await queries.invalidateQueries({queryKey:['staff-availability', user.id]});
      toast({
        title: t('staff.breakStartedTitle'),
        description: t('staff.breakStartedDescription', { duration })
      });
      
      onBreakStatusChange();
      return true;
    } catch (error) {
      console.error('Error setting break status:', error);
      toast({
        variant: 'destructive',
        title: t('common.error'),
        description: t('staff.breakErrorDescription')
      });
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    isSubmitting,
    breakType,
    setBreakType,
    customDuration,
    setCustomDuration,
    handleTakeBreak,
    getDuration
  };
}