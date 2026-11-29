
import React from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { CreateAppointmentDialog } from './CreateAppointmentDialog';
import { AppointmentFilters } from './AppointmentFilters';
import { AppointmentPageHeader } from './appointment-table/AppointmentPageHeader';
import { AppointmentStatusCards } from './appointment-table/AppointmentStatusCards';
import { AppointmentTableContent } from './appointment-table/AppointmentTableContent';
import { useAppointmentTableLogic } from './appointment-table/hooks/useAppointmentTableLogic';

const EnhancedAppointmentTable: React.FC = () => {
  const { t } = useTranslation();
  const {
    appointments,
    isLoading,
    statusCounts,
    page, total, setPage, isError,
    createDialogOpen,
    setCreateDialogOpen,
    showFilters,
    setShowFilters,
    refetch,
    handleAction,
    handleFiltersChange
  } = useAppointmentTableLogic();

  return (
    <TooltipProvider>
      <div className="space-y-8 p-6 bg-gray-50 min-h-screen">
        {/* Page Header */}
        <AppointmentPageHeader
          showFilters={showFilters}
          onToggleFilters={() => setShowFilters(!showFilters)}
          onRefresh={refetch}
          onCreateAppointment={() => setCreateDialogOpen(true)}
        />

        {/* Status Overview Cards */}
        {statusCounts && <AppointmentStatusCards statusCounts={statusCounts} />}

        {/* Filters Section */}
        <div hidden={!showFilters}>
            <AppointmentFilters onFiltersChange={handleFiltersChange} />
        </div>

        {/* Main Appointments Table */}
        {isError ? <div role="alert"><p>{t('staff.queueUnavailable')}</p>
          <Button onClick={() => refetch()}>{t('public.booking.retry')}</Button></div> : <AppointmentTableContent
          appointments={appointments}
          isLoading={isLoading}
          onAction={handleAction}
          onCreateAppointment={() => setCreateDialogOpen(true)}
        />}
        {!isError && total > 25 && <nav aria-label={t('appointments.title')} className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page-1)}>{t('common.previous')}</Button>
          <span role="status">{page*25+1}–{Math.min((page+1)*25,total)} / {total}</span>
          <Button variant="outline" disabled={(page+1)*25 >= total} onClick={() => setPage(page+1)}>{t('common.next')}</Button>
        </nav>}

        <CreateAppointmentDialog
          open={createDialogOpen}
          onOpenChange={setCreateDialogOpen}
        />
      </div>
    </TooltipProvider>
  );
};

export default EnhancedAppointmentTable;
