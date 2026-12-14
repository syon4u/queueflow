import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { useStaffOffices } from '@/hooks/useStaffOffices';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useQueue } from '@/context/QueueContext';
import { useMyStaffShift } from '@/hooks/use-staff-availability';
import { ticketNumber, type StaffQueueFilters } from '@/components/staff/useStaffQueueFilters';
import { useQueueCopy } from '@/components/staff/useQueueCopy';
import { Users, Phone, UserCheck, UserX, AlertTriangle, MapPin } from 'lucide-react';

interface QueueOperationsPanelProps {
  variant?: 'staff' | 'admin';
  showAdvancedControls?: boolean;
  filters?: StaffQueueFilters;
  offices: ReturnType<typeof useStaffOffices>;
}

export const QueueOperationsPanel: React.FC<QueueOperationsPanelProps> = ({
  variant = 'staff', showAdvancedControls = false, filters, offices,
}) => {
  const {
    customers, currentCustomer, locationId, setLocationId, takeOverVisit,
    callNextCustomer, markAsServed, markAsNoShow, isLoading, stats,
  } = useQueue();
  const { t } = useTranslation();
  const copy = useQueueCopy();
  const { canTakeTicket } = useMyStaffShift();
  const id = useId();
  // This assignment can be outside the selected office. Identify its own
  // office and keep its controls available independently of the row filters.
  const servingOffice = offices.data?.find(office => office.id === currentCustomer?.locationId)?.name;

  return (
    <div className="space-y-3">
      {currentCustomer && (
        <Card role="region" aria-label={copy.serving} className="border-green-300 bg-green-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 space-y-1 break-words text-green-950">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <UserCheck className="h-4 w-4" aria-hidden />{copy.serving}
                <Badge className="bg-green-800 font-mono text-white">
                  #{ticketNumber(currentCustomer.id)}
                </Badge>
              </div>
              <h3 className="text-xl font-semibold">{currentCustomer.name}</h3>
              <p>{currentCustomer.service}</p>
              {servingOffice && <p className="flex items-center gap-1 text-sm">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0">{servingOffice}</span>
              </p>}
              {currentCustomer.phone && <p className="flex items-center gap-1 text-sm">
                <Phone className="h-4 w-4 shrink-0" aria-hidden />{currentCustomer.phone}
              </p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={markAsNoShow} variant="outline"
                className="border-red-300 text-red-800 hover:bg-red-50 hover:text-red-900" disabled={isLoading}>
                <UserX aria-hidden />{copy.no_show}
              </Button>
              <Button onClick={markAsServed} className="bg-green-800 text-white hover:bg-green-900" disabled={isLoading}>
                <UserCheck aria-hidden />{copy.finish}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {!currentCustomer && canTakeTicket && customers.filter(customer => customer.handoffAvailable).map(customer => (
        <Button key={customer.id} onClick={() => takeOverVisit(customer)} disabled={isLoading}
          className="mr-2 h-auto max-w-full whitespace-normal break-words">
          {t('staff.takeOver', { name: customer.name, ticket: ticketNumber(customer.id) })}
        </Button>
      ))}
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <Users className="h-5 w-5" aria-hidden />{copy.controls}
            {variant === 'admin' && <Badge variant="outline">Admin View</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {variant === 'staff' && <div className="min-w-0">
              {offices.isError && <p role="alert">{t('staff.officeLoadFailed')}</p>}
              {offices.data?.length === 0 && <p role="status">{t('staff.noOffice')}</p>}
              {offices.data && offices.data.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">
                <label htmlFor="queue-office">{t('staff.queueOffice')}</label>
                <select id="queue-office" onFocus={() => { void offices.refetch(); }}
                  className="h-10 max-w-full rounded-md border border-input bg-background px-3"
                  value={locationId} disabled={isLoading || !!currentCustomer}
                  onChange={event => {
                    filters?.clear();
                    setLocationId(event.target.value);
                  }}>
                  <option value="">{offices.data.length === 1 ? offices.data[0].name : t('staff.allOffices')}</option>
                  {offices.data.length > 1 && offices.data.map(office => <option key={office.id} value={office.id}>{office.name}</option>)}
                </select>
              </div>}
            </div>}
            <div className="flex flex-wrap gap-3">
              <Button onClick={callNextCustomer}
                disabled={isLoading || !canTakeTicket || !!currentCustomer || stats.waitingCustomers === 0 || filters?.active}
                aria-describedby={filters?.active ? id : undefined}
                className="h-auto min-h-10 whitespace-normal">
                <Phone aria-hidden />{isLoading ? t('common.loading') : copy.call}
              </Button>
              {showAdvancedControls && (
                <Button disabled variant="destructive">
                  <AlertTriangle aria-hidden />Reset Queue
                </Button>
              )}
            </div>
          </div>
          <div role="status" aria-atomic="true" id={id} className="text-sm text-slate-700 empty:!mt-0">
            {filters?.active && copy.filtered}
          </div>
          {variant === 'admin' && (
            <div className="mt-4 rounded-lg bg-blue-50 p-3">
              <p className="text-sm text-blue-700">
                <strong>Admin Note:</strong> Bulk queue reset is unavailable until an override policy is approved.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
