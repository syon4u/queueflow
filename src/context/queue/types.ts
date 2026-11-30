import type { QueueConnection } from '@/lib/queueRevisionFeed';

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  service: string;
  serviceDuration?: number;
  locationId?: string | null;
  handoffVersion?: number;
  handoffAvailable?: boolean;
  startedAt?: string | null;
  assignedStaffId?: string | null;
  priority: 'normal' | 'priority';
  status: 'waiting' | 'serving' | 'served' | 'no_show';
  joinedAt: Date;
  calledAt?: Date;
  estimatedWaitTime?: number;
  notes?: string;
}

export interface QueueStats {
  totalCustomers: number;
  waitingCustomers: number;
  servedCustomers: number;
  noShowCustomers: number;
  averageWaitTime: number;
}

export interface QueueContextType {
  customers: Customer[];
  queueConnection: QueueConnection;
  queueReady: boolean;
  queueReadFailed: boolean;
  refreshQueue: () => void;
  currentCustomer: Customer | null;
  isLoading: boolean;
  stats: QueueStats;
  queueStatus: 'open' | 'closed';
  locationId: string;
  setLocationId: (id: string) => void;
  takeOverVisit: (ticket: Customer) => Promise<void>;
  addCustomer: (customer: Omit<Customer, 'id' | 'joinedAt' | 'status'>) => void;
  callNextCustomer: () => void;
  markAsServed: () => void;
  markAsNoShow: () => void;
  removeCustomer: (id: string) => void;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  getQueuePosition: (customerId: string) => number;
  getEstimatedWaitTime: (customerId: string) => number;
  resetQueue: () => void;
  setQueueStatus: (status: 'open' | 'closed') => void;
}
