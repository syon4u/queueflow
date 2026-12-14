import { useState } from 'react';
import type { Customer } from '@/context/QueueContext';

// Signage and printed tickets show only the final eight characters. Never
// expose the full appointment UUID, phone, notes or email through search.
export const ticketNumber = (id: string) => id.slice(-8).toUpperCase();

const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function useStaffQueueFilters() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Customer['status'] | ''>('');
  const term = normalize(query);
  return {
    query, setQuery, status, setStatus,
    active: !!(term || status),
    clear() {
      setQuery('');
      setStatus('');
    },
    matches(customer: Customer) {
      if (status && customer.status !== status) return false;
      if (!term) return true;
      const ticket = ticketNumber(customer.id).toLowerCase();
      if (term.startsWith('#')) return term.length > 1 && ticket.startsWith(term.slice(1));
      // Bare short strings such as "a" should not match random ticket hex.
      return normalize(customer.name).includes(term) || ticket === term || normalize(customer.service).includes(term);
    },
  };
}

export type StaffQueueFilters = ReturnType<typeof useStaffQueueFilters>;
