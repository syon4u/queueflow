import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { checkStaffAvailability } from '@/services/staff-availability';
import StaffStatusSection from './StaffStatusSection';
import { StaffAvailabilityOverview } from './break-management/StaffAvailabilityOverview';

export function SmartBreakManagement() {
  const { user, roles } = useAuth();
  const { t } = useTranslation();
  const coverage = useQuery({
    queryKey: ['staff-coverage', user?.id],
    queryFn: () => checkStaffAvailability(user?.id),
    enabled: !!user,
    retry: false,
  });

  return (
    <div className="space-y-6">
      {(roles.includes('staff') || roles.includes('admin')) && (
        <StaffStatusSection onStatusChange={() => coverage.refetch()} />
      )}
      {coverage.isError ? <div role="alert">
        <p>{t('staff.statusFetchError')}</p>
        <Button onClick={() => coverage.refetch()}>{t('public.booking.retry')}</Button>
      </div> : coverage.isSuccess ? <StaffAvailabilityOverview availableStaff={coverage.data} />
        : <p role="status">{t('common.loading')}</p>}
    </div>
  );
}
