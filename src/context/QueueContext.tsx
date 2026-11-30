
import React, { createContext, useContext, useState, ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { QueueContextType, Customer } from './queue/types';
import { useQueueData } from './queue/useQueueData';
import { useQueueOperations } from './queue/useQueueOperations';
import { useQueueStats, useQueueHelpers } from './queue/useQueueStats';

const QueueContext = createContext<QueueContextType | undefined>(undefined);

export const useQueue = () => {
  const context = useContext(QueueContext);
  if (!context) {
    throw new Error('useQueue must be used within a QueueProvider');
  }
  return context;
};

export const QueueProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [queueStatus, setQueueStatus] = useState<'open' | 'closed'>('open');
  const [locationId, setLocationId] = useState('');

  // Get queue data from database
  const { customers: allCustomers, queueConnection, queueReady, queueReadFailed, refreshQueue } = useQueueData();

  const customers = locationId ? allCustomers.filter(customer => customer.locationId === locationId) : allCustomers;
  const currentCustomer = allCustomers.find(c => c.status === 'serving' && c.assignedStaffId === user?.id) ?? null;

  // Calculate stats
  const stats = useQueueStats(customers);

  // Get queue operations
  const {
    isLoading,
    addCustomer,
    callNextCustomer,
    takeOverVisit,
    markAsServed,
    markAsNoShow,
    removeCustomer,
    updateCustomer,
    resetQueue
  } = useQueueOperations(customers, currentCustomer);

  // Get helper functions
  const { getQueuePosition, getEstimatedWaitTime } = useQueueHelpers(customers);

  return (
    <QueueContext.Provider value={{
      customers,
      queueConnection,
      queueReady,
      queueReadFailed,
      refreshQueue,
      currentCustomer,
      isLoading,
      stats,
      queueStatus,
      locationId,
      setLocationId,
      addCustomer,
      callNextCustomer,
      takeOverVisit,
      markAsServed,
      markAsNoShow,
      removeCustomer,
      updateCustomer,
      getQueuePosition,
      getEstimatedWaitTime,
      resetQueue,
      setQueueStatus
    }}>
      {children}
    </QueueContext.Provider>
  );
};

// Export types for backward compatibility
export type { Customer, QueueStats } from './queue/types';
