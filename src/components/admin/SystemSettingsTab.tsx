
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Settings, Database, Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const SystemSettingsTab: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-4">System Settings</h2>
        <p className="text-muted-foreground mb-6">
          Configure system-wide settings and monitor backend health.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Backend Health Check */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Backend Health
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              Check the status of all backend services, database connections, and configurations.
            </p>
            <Button 
              onClick={() => navigate('/backend-health')}
              className="w-full"
            >
              Run Health Check
            </Button>
          </CardContent>
        </Card>

        {/* Database Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              Database Settings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              Monitor database performance and manage data retention policies.
            </p>
            <Button variant="outline" className="w-full" disabled>
              Coming Soon
            </Button>
          </CardContent>
        </Card>

        <Card role="group" aria-labelledby="admin-office-hours">
          <CardHeader>
            <CardTitle id="admin-office-hours" className="flex items-center gap-2">
              <Settings aria-hidden="true" className="h-5 w-5" />
              {t('admin.officeHours')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{t('admin.officeHoursUnavailable')}</p>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Button 
              variant="outline" 
              onClick={() => navigate('/backend-health')}
              className="flex items-center gap-2"
            >
              <Activity className="h-4 w-4" />
              Backend Health Check
            </Button>
            <Button variant="outline" disabled>
              <Database className="h-4 w-4 mr-2" />
              Database Backup
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default SystemSettingsTab;
