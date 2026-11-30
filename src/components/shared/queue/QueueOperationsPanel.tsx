
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useStaffOffices } from '@/hooks/useStaffOffices';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useQueue } from '@/context/QueueContext';
import { useMyStaffShift } from '@/hooks/use-staff-availability';
import { 
  Users, 
  Phone, 
  UserCheck, 
  UserX, 
  AlertTriangle,
  Clock
} from 'lucide-react';

interface QueueOperationsPanelProps {
  variant?: 'staff' | 'admin';
  showAdvancedControls?: boolean;
}

export const QueueOperationsPanel: React.FC<QueueOperationsPanelProps> = ({ 
  variant = 'staff',
  showAdvancedControls = false 
}) => {
  const { 
    customers, currentCustomer, locationId, setLocationId, takeOverVisit,
    callNextCustomer, 
    markAsServed, 
    markAsNoShow, 
    isLoading,
    stats 
  } = useQueue();
  const { t } = useTranslation();
  const offices = useStaffOffices();
  const { canTakeTicket } = useMyStaffShift();

  return (
    <div className="space-y-4">
      {variant === 'staff' && <div className="space-y-2">
        {offices.isError && <p role="alert">{t('staff.officeLoadFailed')}</p>}
        {offices.data?.length === 0 && <p role="status">{t('staff.noOffice')}</p>}
        {offices.data && offices.data.length > 0 && <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="queue-office">{t('staff.queueOffice')}</label>
          <select id="queue-office" onFocus={() => { void offices.refetch(); }} className="rounded-md border bg-background p-2" value={locationId} disabled={isLoading || !!currentCustomer}
            onChange={event => setLocationId(event.target.value)}>
            <option value="">{offices.data.length === 1 ? offices.data[0].name : t('staff.allOffices')}</option>
            {offices.data.length > 1 && offices.data.map(office => <option key={office.id} value={office.id}>{office.name}</option>)}
          </select>
        </div>}
      </div>}
      {!currentCustomer && canTakeTicket && customers.filter(customer => customer.handoffAvailable).map(customer => (
        <Button key={customer.id} onClick={() => takeOverVisit(customer)} disabled={isLoading}>
          {t('staff.takeOver', { name: customer.name, ticket: customer.id.slice(-8).toUpperCase() })}
        </Button>
      ))}
      {/* Current Customer Being Served */}
      {currentCustomer && (
        <Card className="border-green-500 bg-gradient-to-r from-green-50 to-green-100">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-800">
              <Users className="h-5 w-5" />
              Now Serving
              <Badge className="bg-green-600 text-white ml-2">ACTIVE</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <h3 className="text-xl font-semibold text-green-900">{currentCustomer.name}</h3>
                <p className="text-green-700 flex items-center gap-1">
                  <Clock className="h-4 w-4" />
                  {currentCustomer.service}
                </p>
                {currentCustomer.phone && (
                  <p className="text-green-600 flex items-center gap-1">
                    <Phone className="h-4 w-4" />
                    {currentCustomer.phone}
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <Button 
                  onClick={markAsNoShow} 
                  variant="outline" 
                  className="border-red-300 hover:bg-red-50 text-red-700"
                  disabled={isLoading}
                >
                  <UserX className="h-4 w-4 mr-2" />
                  No-Show
                </Button>
                <Button 
                  onClick={markAsServed} 
                  className="bg-green-600 hover:bg-green-700 text-white"
                  disabled={isLoading}
                >
                  <UserCheck className="h-4 w-4 mr-2" />
                  Mark Served
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Queue Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Queue Controls
            {variant === 'admin' && (
              <Badge variant="outline" className="ml-2">Admin View</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Button 
              onClick={callNextCustomer} 
              disabled={isLoading || !canTakeTicket || !!currentCustomer || stats.waitingCustomers === 0}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Phone className="h-4 w-4 mr-2" />
              {isLoading ? 'Calling...' : 'Call Next Customer'}
            </Button>
            
            {showAdvancedControls && (
              <Button 
                disabled
                variant="destructive"
                className="bg-red-600 hover:bg-red-700"
              >
                <AlertTriangle className="h-4 w-4 mr-2" />
                Reset Queue
              </Button>
            )}
          </div>
          
          {variant === 'admin' && (
            <div className="mt-4 p-3 bg-blue-50 rounded-lg">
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
