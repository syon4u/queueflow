
import React, { useState } from 'react';
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { QueueProvider, useQueue } from '@/context/QueueContext';
import { useStaffNotifications } from '@/hooks/useStaffNotifications';
import { StaffSidebar } from '@/components/layout/StaffSidebar';
import { StaffMainContent } from '@/components/staff/StaffMainContent';
import StaffShortcuts from '@/components/staff/StaffShortcuts';
import { useAppData } from '@/hooks/useAppData';

const StaffPageContent = () => {
  // Only the small public lists gate first paint. The Appointments and
  // Customer Search sections fetch the appointments table themselves when
  // they mount; `refetch` still invalidates whichever lists are on screen.
  const { refetch: refreshAppointments, isLoading } = useAppData({ appointments: false });
  const [activeSection, setActiveSection] = useState('basic-queue');
  const [showShortcutsDialog, setShowShortcutsDialog] = useState(false);
  
  // Enable staff notifications
  useStaffNotifications();

  const { refreshQueue } = useQueue();
  const handleRefresh = () => {
    refreshAppointments();
    refreshQueue();
  };

  const handleSettingsClick = () => {
    setShowShortcutsDialog(true);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex w-full bg-gray-50">
        <div className="flex justify-center items-center w-full">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-gray-50">
        <StaffSidebar
          activeSection={activeSection}
          onSectionChange={setActiveSection}
          notificationCount={0}
        />
        
        <SidebarInset className="flex-1 min-w-0">
          <SidebarTrigger className="m-2 md:hidden" />
          <StaffMainContent
            activeSection={activeSection}
            onRefresh={handleRefresh}
            onSettingsClick={handleSettingsClick}
            onStatusChange={handleRefresh}
          />
        </SidebarInset>
      </div>
      
      {/* Keyboard shortcuts dialog */}
      <StaffShortcuts 
        open={showShortcutsDialog} 
        onClose={() => setShowShortcutsDialog(false)} 
      />
    </SidebarProvider>
  );
};

const StaffPage = () => {
  return (
    <QueueProvider>
      <StaffPageContent />
    </QueueProvider>
  );
};

export default StaffPage;
