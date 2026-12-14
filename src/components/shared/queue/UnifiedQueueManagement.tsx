
import React from 'react';
import { QueueOperationsPanel } from './QueueOperationsPanel';
import { QueueStatsCards } from './QueueStatsCards';
import { SharedQueueTable } from './SharedQueueTable';
import { useQueue } from '@/context/QueueContext';
import { useAuth } from '@/context/AuthContext';
import type { StaffQueueFilters } from '@/components/staff/useStaffQueueFilters';
import { useStaffOffices } from '@/hooks/useStaffOffices';

interface UnifiedQueueManagementProps {
  variant?: 'staff' | 'admin';
  showAdvancedControls?: boolean;
  showAllStatuses?: boolean;
  filters?: StaffQueueFilters;
  searchOnly?: boolean;
}

export const UnifiedQueueManagement: React.FC<UnifiedQueueManagementProps> = ({
  variant = 'staff',
  showAdvancedControls = false,
  filters,
  searchOnly = false,
  showAllStatuses = false
}) => {
  const { role } = useAuth();
  const offices = useStaffOffices();
  const officeNames = React.useMemo(
    () => new Map(offices.data?.map(office => [office.id, office.name] as const)), [offices.data],
  );

  const { queueReady, queueReadFailed } = useQueue();
  if (searchOnly) return <SharedQueueTable filters={filters} officeNames={officeNames} searchable showAllStatuses />;
  if (queueReadFailed || (filters && !queueReady)) return <SharedQueueTable variant={variant} filters={filters} />;

  // Determine actual variant based on user role if not explicitly set
  const effectiveVariant = variant === 'admin' || role === 'admin' ? 'admin' : 'staff';
  const effectiveAdvancedControls = showAdvancedControls || role === 'admin';
  const effectiveShowAllStatuses = showAllStatuses || role === 'admin';

  return (
    <div className="space-y-4">
      {/* Queue Statistics */}
      <QueueStatsCards variant={effectiveVariant} />
      
      {/* Queue Operations */}
      <QueueOperationsPanel 
        variant={effectiveVariant} 
        offices={offices}
        filters={filters}
        showAdvancedControls={effectiveAdvancedControls}
      />
      
      {/* Queue Table */}
      <SharedQueueTable 
        variant={effectiveVariant}
        officeNames={officeNames}
        filters={filters}
        showAllStatuses={effectiveShowAllStatuses}
      />
    </div>
  );
};
