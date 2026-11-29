
import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Settings, RefreshCw, Shield, Users, UserCheck, Calendar, Activity } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Breadcrumb from '@/components/navigation/Breadcrumb';

interface AdminDashboardHeaderProps {
  totalProfiles: number | undefined;
  staffAssignments: number | undefined;
  todayAppointments: number | undefined;
  onRefresh: () => void;
  onSettingsClick: () => void;
}

export const AdminDashboardHeader: React.FC<AdminDashboardHeaderProps> = ({
  totalProfiles,
  staffAssignments,
  todayAppointments,
  onRefresh,
  onSettingsClick
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <Breadcrumb 
        items={[
          { label: 'Admin Dashboard', isActive: true }
        ]}
        className="mb-4"
      />

      {/* Header with status and actions */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex items-center gap-3">
          <Shield className="h-8 w-8 text-red-600" />
          <div>
            <h1 className="text-3xl font-bold text-gray-900">{t('admin.dashboard')}</h1>
            <p className="text-gray-600 mt-1">{t('admin.managementDescription')}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onRefresh}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" aria-label="Open system settings" onClick={onSettingsClick}>
            <Settings className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Status Cards Row - Consistent with Staff */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">System Status</p>
                <Link className="underline" to="/backend-health">View health checks</Link>
              </div>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Profiles</p>
                <div className="text-2xl font-bold text-blue-600">{totalProfiles ?? '—'}</div>
              </div>
              <Users className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Staff role assignments</p>
                <div className="text-2xl font-bold text-green-600">{staffAssignments ?? '—'}</div>
              </div>
              <UserCheck className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Today's appointments (UTC)</p>
                <div className="text-2xl font-bold text-amber-600">{todayAppointments ?? '—'}</div>
              </div>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
