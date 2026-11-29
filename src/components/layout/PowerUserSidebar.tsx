
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BaseSidebar } from './BaseSidebar';
import { 
  Users, 
  MapPin, 
  MessageSquare, 
  BarChart3, 
  Calendar,
  ClipboardList,
  Home,
  Plus,
  Wrench
} from 'lucide-react';

const navigationGroups = [
  {
    label: 'Operations',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: Home,
        description: 'Overview and today\'s activities'
      },
      {
        id: 'appointments',
        label: 'Appointments',
        icon: Calendar,
        description: 'Manage today\'s schedule'
      }
    ]
  },
  {
    label: 'Administration',
    items: [
      {
        id: 'users',
        label: 'User Administration',
        icon: Users,
        description: 'Manage user accounts and roles'
      },
      {
        id: 'locations',
        label: 'Locations & Services',
        icon: MapPin,
        description: 'Configure locations and services'
      },
      {
        id: 'communications',
        label: 'SMS & Notifications',
        icon: MessageSquare,
        description: 'Manage communication templates'
      }
    ]
  },
  {
    label: 'Analytics & Management',
    items: [
      {
        id: 'reports',
        label: 'Reports & Analytics',
        icon: BarChart3,
        description: 'View performance metrics'
      },
      {
        id: 'overrides',
        label: 'Appointment Overrides',
        icon: ClipboardList,
        description: 'Special appointment management'
      },
      {
        id: 'advanced-tools',
        label: 'Advanced Tools',
        icon: Wrench,
        description: 'Performance analytics, break management, and advanced features'
      }
    ]
  }
];

interface PowerUserSidebarProps {
  activeItem: string;
  onItemChange: (item: string) => void;
}

export const PowerUserSidebar: React.FC<PowerUserSidebarProps> = ({
  activeItem,
  onItemChange
}) => {
  const navigate = useNavigate();
  return (
    <BaseSidebar
      title="Power User Portal"
      subtitle="Comprehensive Management Tools"
      userRole="Power User"
      navigationGroups={navigationGroups}
      quickActions={[{ label: 'New Appointment', icon: Plus, onClick: () => navigate('/new-appointment'), iconColor: 'text-blue-600' }]}
      activeItem={activeItem}
      onItemChange={onItemChange}
    />
  );
};
