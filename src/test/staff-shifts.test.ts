import { describe, expect, it } from 'vitest';
import { routeCustomer } from '@/services/customer-routing';
import { mapStatusToUnionType } from '@/utils/status-mapping';
import type { WorkloadDistribution } from '@/types/workload-distribution';

const employee = (staffId: string, shift: string | null, currentLoad = 0): WorkloadDistribution => ({
  staffId, name: staffId, status: mapStatusToUnionType(shift), currentLoad, capacity: 2,
  nextAvailable: null, utilization: currentLoad * 50, specialties: [],
});

describe('shift-based routing suggestions', () => {
  const unavailable = [
    employee('Account active', 'active'), employee('No shift', null),
    employee('Break', 'on_break'), employee('Meeting', 'in_meeting'), employee('Fully booked', 'available', 2),
  ];

  it('leaves the ticket waiting when nobody has capacity on an available shift', () => {
    expect(routeCustomer('visitor', 'service', unavailable).recommendedStaff).toEqual([]);
  });

  it('includes only employees explicitly available with remaining capacity', () => {
    expect(routeCustomer('visitor', 'service', [...unavailable, employee('Working', 'available')]).recommendedStaff)
      .toEqual(['Working']);
  });
});
