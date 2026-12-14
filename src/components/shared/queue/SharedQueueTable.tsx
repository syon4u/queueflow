import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useQueue } from '@/context/QueueContext';
import { Clock, Users } from 'lucide-react';
import { StaffQueueFilterBar } from '@/components/staff/StaffQueueFilterBar';
import { ticketNumber, type StaffQueueFilters } from '@/components/staff/useStaffQueueFilters';
import { useQueueCopy } from '@/components/staff/useQueueCopy';

interface SharedQueueTableProps {
  variant?: 'staff' | 'admin';
  showAllStatuses?: boolean;
  searchable?: boolean;
  filters?: StaffQueueFilters;
  officeNames?: ReadonlyMap<string, string>;
}

const statusColors = {
  waiting: 'bg-amber-50 text-amber-900 border-amber-200',
  serving: 'bg-green-100 text-green-900 border-green-300',
  served: 'bg-blue-50 text-blue-900 border-blue-200',
  no_show: 'bg-red-50 text-red-900 border-red-200',
};

export const SharedQueueTable: React.FC<SharedQueueTableProps> = ({
  variant = 'staff',
  searchable = false,
  showAllStatuses = false,
  filters,
  officeNames,
}) => {
  const { t } = useTranslation();
  const copy = useQueueCopy();
  const { queueReady, queueReadFailed, refreshQueue, customers, getQueuePosition, getEstimatedWaitTime } = useQueue();
  const visible = showAllStatuses ? customers : customers.filter(c => c.status === 'waiting' || c.status === 'serving');
  // Only the rendered rows are filtered. Position and wait use the full office queue.
  const rows = filters?.active ? visible.filter(filters.matches) : visible;
  const now = Date.now();
  const title = searchable ? t('staff.searchQueue') : variant === 'admin' ? 'Queue Overview' :
    showAllStatuses ? t('staff.queueActivity') : copy.active;

  return (
    <Card className="min-w-0">
      <CardHeader className="p-4">
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          <Clock className="h-5 w-5" aria-hidden />
          {title}
          {variant === 'admin' && <Badge variant="outline">Admin View</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        {queueReadFailed ? <div role="alert">
          <p>{t('staff.queueUnavailable')}</p>
          <Button onClick={() => refreshQueue()}>{t('public.booking.retry')}</Button>
        </div> : filters && !queueReady ? <p role="status">{t('common.loading')}</p> : <>
          {filters && <StaffQueueFilterBar filters={filters} shown={rows.length} total={visible.length} showAllStatuses={showAllStatuses} />}
          {rows.length > 0 ? (
            <Table scrollLabel={t('staff.queueActivity')} aria-label={title}>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>{t('appointments.customer')}</TableHead>
                  <TableHead>{t('appointments.service')}</TableHead>
                  <TableHead>{t('appointments.status')}</TableHead>
                  <TableHead>{copy.position}</TableHead>
                  <TableHead>{copy.wait}</TableHead>
                  <TableHead>{copy.since}</TableHead>
                  {variant === 'admin' && <TableHead>Priority</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(customer => {
                  const serving = customer.status === 'serving';
                  const waiting = customer.status === 'waiting';
                  const elapsed = Math.max(0, Math.floor((now - customer.joinedAt.getTime()) / 60000));
                  const office = customer.locationId && officeNames?.get(customer.locationId);
                  return (
                    <TableRow key={customer.id} className={serving ? 'bg-green-50 border-green-200' : ''}>
                      <TableCell className="min-w-36 max-w-64 break-words font-medium">
                        {customer.name}
                        {filters && <div className="mt-1 font-mono text-xs text-slate-700">
                          <span className="sr-only">{copy.ticket} </span><span>#{ticketNumber(customer.id)}</span>
                        </div>}
                      </TableCell>
                      <TableCell className="min-w-32 max-w-64 break-words">
                        {customer.service || t('common.notAvailable')}
                        {office && <div className="mt-1 text-xs text-slate-600">{office}</div>}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusColors[customer.status]}>{copy[customer.status]}</Badge>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">{waiting ? '#' + getQueuePosition(customer.id) : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">{waiting ? getEstimatedWaitTime(customer.id) + ' min' : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">{waiting || serving ? elapsed + ' min' : '—'}</TableCell>
                      {variant === 'admin' && <TableCell>
                        <Badge variant="outline">{customer.priority === 'priority' ? 'High Priority' : 'Standard'}</Badge>
                      </TableCell>}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="py-8 text-center">
              <Users className="mx-auto mb-3 h-8 w-8 text-slate-500" aria-hidden />
              <p className="font-medium">{filters?.active ? t('staff.noMatches') : showAllStatuses ? copy.emptyActivity : copy.empty}</p>
            </div>
          )}
        </>}
      </CardContent>
    </Card>
  );
};
