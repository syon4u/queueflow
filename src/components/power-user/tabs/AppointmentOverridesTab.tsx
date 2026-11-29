import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function AppointmentOverridesTab() {
  return (
    <Card>
      <CardHeader><CardTitle>Appointment overrides</CardTitle></CardHeader>
      <CardContent>
        <p>Override requests and approvals are unavailable in this release. Existing appointment times and queue capacity rules still apply.</p>
      </CardContent>
    </Card>
  );
}
