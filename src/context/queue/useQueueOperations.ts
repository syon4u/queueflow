
import { useTranslation } from 'react-i18next';
import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { Customer } from './types';

export const useQueueOperations = (customers: Customer[], currentCustomer: Customer | null) => {
  const [isLoading, setIsLoading] = useState(false);
  const [pendingCallRequest, setPendingCallRequest] = useState(false);
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const addCustomer = (customerData: Omit<Customer, 'id' | 'joinedAt' | 'status'>) => {
    toast({
      title: 'Feature Not Implemented',
      description: 'Adding customers requires appointment creation in the database',
      variant: 'destructive',
    });
  };

  const transition = useCallback(async (customer: Customer, action: 'call_customer' | 'mark_served' | 'mark_no_show') => {
    if (!user) return;
    setIsLoading(true);
    try {
      const { data: changed, error } = await supabase.rpc('staff_queue_transition', {
        p_appointment_id: customer.id,
        p_action: action,
      });
      if (error) throw new Error(error.message);
      if (changed && action === 'call_customer') {
        await supabase.from('staff_notification_queue').insert({
          staff_id: user.id,
          type: 'customer_called',
          title: 'Customer Called',
          message: `${customer.name} is now being served`,
          data: { customer_id: customer.id, customer_name: customer.name },
        });
      }
      const titles = { call_customer: 'Customer Called', mark_served: 'Customer Served', mark_no_show: 'Marked as No-Show' };
      toast({ title: titles[action], description: customer.name });
    } catch (error) {
      toast({ title: 'Queue action failed', description: error instanceof Error ? error.message : 'Try again.', variant: 'destructive' });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['queue-appointments'] });
      setIsLoading(false);
    }
  }, [user, queryClient, toast]);

  const callNextCustomer = useCallback(async () => {
    if (!user) return;

    // A fresh queue read after completion will resolve a pending call.
    if (currentCustomer) {
      // Queue the request instead of blocking
      setPendingCallRequest(true);
      toast({
        title: 'Request Queued',
        description: 'Your request to call the next customer has been queued. Complete your current customer first.',
        variant: 'default'
      });
      return;
    }

    const next = customers.filter(c => c.status === 'waiting')
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0];
    if (next) await transition(next, 'call_customer');
  }, [user, currentCustomer, customers, toast, transition]);

  useEffect(() => {
    if (pendingCallRequest && !currentCustomer && !isLoading) {
      setPendingCallRequest(false);
      void callNextCustomer();
    }
  }, [pendingCallRequest, currentCustomer, isLoading, callNextCustomer]);

  const takeOverVisit = async (ticket: Customer) => {
    if (!ticket.assignedStaffId || !ticket.startedAt || ticket.handoffVersion == null) return;
    setIsLoading(true);
    try {
      const { error } = await supabase.rpc('staff_take_over_visit', {
        p_visit: ticket.id, p_from: ticket.assignedStaffId, p_started: ticket.startedAt, p_version: ticket.handoffVersion,
      });
      if (error) throw error;
      toast({ title: t('staff.handoffAccepted'), description: ticket.name });
    } catch {
      toast({ title: t('staff.handoffUnavailable'), variant: 'destructive' });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['queue-appointments', user?.id] });
      setIsLoading(false);
    }
  };
  const markAsServed = async () => {
    if (currentCustomer) await transition(currentCustomer, 'mark_served');
  };
  const markAsNoShow = async () => {
    if (currentCustomer) await transition(currentCustomer, 'mark_no_show');
  };

  const removeCustomer = (id: string) => {
    toast({
      title: 'Feature Not Implemented',
      description: 'Removing customers requires database operations',
      variant: 'destructive',
    });
  };

  const updateCustomer = (id: string, updates: Partial<Customer>) => {
    toast({
      title: 'Feature Not Implemented',
      description: 'Updating customers requires database operations',
      variant: 'destructive',
    });
  };

  const resetQueue = () => {
    toast({
      title: 'Feature Not Implemented',
      description: 'Resetting queue requires database operations',
      variant: 'destructive',
    });
  };

  return {
    isLoading,
    pendingCallRequest,
    addCustomer,
    callNextCustomer,
    takeOverVisit,
    markAsServed,
    markAsNoShow,
    removeCustomer,
    updateCustomer,
    resetQueue
  };
};
