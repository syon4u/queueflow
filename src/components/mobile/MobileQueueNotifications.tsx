import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

interface Props {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}

export function MobileQueueNotifications({ enabled, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader><CardTitle>{t('public.mobileQueue.notifications.title')}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="ticket-alerts">{t('public.mobileQueue.deviceAlerts')}</Label>
          <Switch id="ticket-alerts" checked={enabled} onCheckedChange={onChange} />
        </div>
        <p>{t('public.mobileQueue.deviceAlertDetails')}</p>
      </CardContent>
    </Card>
  );
}
