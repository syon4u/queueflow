import React, { useRef, useState } from 'react';
import { QueueConnectionNotice } from '@/components/shared/queue/QueueConnectionNotice';
import { useQueue } from '@/context/QueueContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Bell, Keyboard, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StaffStatusSection from './StaffStatusSection';
import { SharedQueueTable } from '@/components/shared/queue/SharedQueueTable';
import EnhancedAppointmentTable from './EnhancedAppointmentTable';
import { UnifiedQueueManagement } from '@/components/shared/queue/UnifiedQueueManagement';
import { UndoActionButton } from './UndoActionButton';
import { StaffAvailabilityControl } from './StaffAvailabilityControl';
import DocumentsPanel from '@/components/documents/DocumentsPanel';
import { useStaffNotifications } from '@/hooks/use-staff-notifications';

interface StaffMainContentProps {
  activeSection: string;
  onRefresh: () => void;
  onSettingsClick: () => void;
  onStatusChange: () => void;
}

export const StaffMainContent: React.FC<StaffMainContentProps> = ({
  activeSection,
  onRefresh,
  onSettingsClick,
  onStatusChange
}) => {
  const { t } = useTranslation();
  const { queueConnection, queueReadFailed } = useQueue();
  const [inboxOpen, setInboxOpen] = useState(false);
  const inboxTitle = useRef<HTMLHeadingElement>(null);
  const { notifications, unreadCount, isLoading: loadingAlerts, isError: failedAlerts, refetch, requestNotificationPermission } = useStaffNotifications();

  const renderSectionContent = () => {
    switch (activeSection) {
      case 'basic-queue':
        return (
          <div className="space-y-6">
            <UnifiedQueueManagement 
              variant="staff" 
              showAdvancedControls={false}
              showAllStatuses={false}
            />
          </div>
        );

      case 'enhanced-queue':
        return <UnifiedQueueManagement variant="staff" showAllStatuses />;

      case 'customer-search':
        return <SharedQueueTable searchable showAllStatuses />;

      case 'appointments':
        return <EnhancedAppointmentTable />;

      case 'documents':
        return <DocumentsPanel />;

      default:
        return (
          <div className="space-y-6">
            <UnifiedQueueManagement 
              variant="staff" 
              showAdvancedControls={false}
              showAllStatuses={false}
            />
          </div>
        );
    }
  };

  return (
    <div className="min-w-0 flex-1">
      {/* Header */}
      <div className="border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/60">
        <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-4 flex-1">
            <div>
              <h1 className="text-xl font-semibold">{t('staff.dashboard')}</h1>
              <p className="text-sm text-muted-foreground">
                {t('staff.manageQueue')}
              </p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            <UndoActionButton />
            
            <Button
              variant="ghost"
              size="sm"
              onClick={onRefresh}
              className="gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              {t('common.refresh')}
            </Button>
            
            <Dialog open={inboxOpen} onOpenChange={setInboxOpen}>
              <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="relative gap-2">
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && <Badge variant="secondary">{unreadCount}</Badge>}
                  {t('staff.notifications')}
                </Button>
              </DialogTrigger>
              <DialogContent
                className="max-h-[85vh] overflow-auto"
                aria-describedby={undefined}
                onOpenAutoFocus={event => {
                  event.preventDefault();
                  inboxTitle.current?.focus();
                }}
                onKeyDown={event => {
                  if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    setInboxOpen(false);
                  }
                }}
              >
                <DialogHeader>
                  <DialogTitle ref={inboxTitle} tabIndex={-1}>{t('staff.notifications')}</DialogTitle>
                </DialogHeader>
                {failedAlerts ? <div role="alert">
                  <p>{t('staff.alertsUnavailable')}</p>
                  <Button onClick={() => refetch()}>{t('public.booking.retry')}</Button>
                </div> : loadingAlerts ? <p role="status">{t('common.loading')}</p> :
                  notifications.length ? <ul className="space-y-3">{notifications.map(item =>
                    <li key={item.id}><strong>{item.title}</strong><p>{item.message}</p></li>
                  )}</ul> : <p>{t('staff.noAlerts')}</p>}
                {'Notification' in window && Notification.permission === 'default' &&
                  <Button onClick={requestNotificationPermission}>{t('staff.deviceAlerts')}</Button>}
              </DialogContent>
            </Dialog>

            <Button
              variant="ghost"
              size="sm"
              onClick={onSettingsClick}
              className="gap-2"
            >
              <Keyboard className="h-4 w-4" />
              {t('staff.keyboardShortcuts')}
            </Button>
          </div>
        </div>
      </div>

      <QueueConnectionNotice connection={queueReadFailed ? 'stale' : queueConnection} />

      {/* Content */}
      <div className="p-3 sm:p-6 space-y-6">
        {/* Status and Availability Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <StaffStatusSection onStatusChange={onStatusChange} />
          <StaffAvailabilityControl />
        </div>

        {/* Main Content */}
        {renderSectionContent()}
      </div>
    </div>
  );
};
