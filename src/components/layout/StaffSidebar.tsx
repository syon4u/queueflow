
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import React from 'react';
import { 
  Users, 
  Calendar,
  Settings,
  Activity,
  Search,
  FileText
} from 'lucide-react';
import { BaseSidebar } from './BaseSidebar';

interface StaffSidebarProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
  notificationCount?: number;
}

export const StaffSidebar: React.FC<StaffSidebarProps> = ({
  activeSection,
  onSectionChange,
  notificationCount = 0
}) => {
  const { t } = useTranslation();
  const { roles } = useAuth();
  const navigationGroups = [
    {
      label: 'Queue Management',
      items: [
        {
          id: 'basic-queue',
          label: 'Queue Dashboard',
          icon: Activity,
          description: 'Main queue operations'
        },
        {
          id: 'enhanced-queue',
          label: t('staff.queueActivity'),
          icon: Users,
          description: 'Advanced queue management'
        }
      ]
    },
    {
      label: 'Appointments & Customers',
      items: [
        {
          id: 'appointments',
          label: 'Appointments',
          icon: Calendar,
          description: 'Manage appointments'
        },
        {
          id: 'customer-search',
          label: t('staff.searchQueue'),
          icon: Search,
          description: t('staff.searchScope')
        },
        {
          id: 'documents',
          label: 'Documents',
          icon: FileText,
          description: 'Upload and manage appointment documents'
        }
      ]
    }
  ];

  const quickActions = [
    ...(roles.includes('customer') ? [{
      label: t('public.lookup.checkQueueStatus'),
      icon: Search,
      // Leave the employee query cache and revision subscriptions with this document.
      onClick: () => window.location.assign(import.meta.env.BASE_URL + 'status'),
      iconColor: 'text-blue-600'
    }] : []),
    ...(roles.includes('admin') ? [{
      label: 'Admin Portal',
      icon: Settings,
      onClick: () => window.location.assign(import.meta.env.BASE_URL + 'admin'),
      iconColor: 'text-blue-600'
    }] : [])
  ];

  return (
    <BaseSidebar
      title="Staff Portal"
      subtitle="QueueFlow"
      userRole="Staff Member"
      navigationGroups={navigationGroups}
      quickActions={quickActions}
      activeItem={activeSection}
      onItemChange={onSectionChange}
    />
  );
};
