
import React from 'react';
import { Customer, QueueStats } from './types';

// `customers` is already scoped by useQueueData to the shared "today" definitions
// (src/lib/dateRanges.ts): waiting = checked in within 24 h, served = completed
// today, no_show = marked today. The counts below just tally those buckets.
export const useQueueStats = (customers: Customer[]): QueueStats => {
  return React.useMemo(() => {
    const totalCustomers = customers.length;
    const waitingCustomers = customers.filter(c => c.status === 'waiting').length;
    const servedCustomers = customers.filter(c => c.status === 'served').length;
    const noShowCustomers = customers.filter(c => c.status === 'no_show').length;
    
    // Calculate average wait time for served customers
    const servedWithWaitTime = customers.filter(c => c.status === 'served' && c.calledAt);
    const averageWaitTime = servedWithWaitTime.length > 0 
      ? servedWithWaitTime.reduce((acc, customer) => {
          if (customer.calledAt) {
            const waitTime = Math.floor((customer.calledAt.getTime() - customer.joinedAt.getTime()) / 60000);
            return acc + waitTime;
          }
          return acc;
        }, 0) / servedWithWaitTime.length
      : 0;

    console.log('QueueStats - Real data calculated:', {
      totalCustomers,
      waitingCustomers,
      servedCustomers,
      noShowCustomers,
      averageWaitTime
    });

    return {
      totalCustomers,
      waitingCustomers,
      servedCustomers,
      noShowCustomers,
      averageWaitTime
    };
  }, [customers]);
};

export const useQueueHelpers = (customers: Customer[]) => React.useMemo(() => {
  const totals = new Map<string | null | undefined, { count: number; minutes: number }>();
  const positions = new Map<string, { position: number; wait: number }>();
  function add(customer: Customer) {
    const ahead = totals.get(customer.locationId) ?? { count: 0, minutes: 0 };
    if (customer.status === 'waiting') {
      positions.set(customer.id, { position: ahead.count + 1, wait: ahead.minutes });
    }
    totals.set(customer.locationId, {
      count: ahead.count + 1,
      minutes: ahead.minutes + (customer.serviceDuration ?? 15),
    });
  }
  customers.filter(c => c.status === 'serving').forEach(add);
  // useQueueData orders equal arrival times by database timestamp, then UUID.
  // The stable sort also places legacy rows using their created_at fallback.
  customers.filter(c => c.status === 'waiting')
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime()).forEach(add);
  return {
    getQueuePosition: (id: string) => positions.get(id)?.position ?? -1,
    getEstimatedWaitTime: (id: string) => positions.get(id)?.wait ?? 0,
  };
}, [customers]);
