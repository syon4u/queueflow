import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table } from '@/components/ui/table';
import { Users } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import type { StaffPerformanceCardProps } from './types';

export default function StaffPerformanceCard({ staffMetrics }: StaffPerformanceCardProps) {
  const { t, i18n } = useTranslation();
  const label = (key: string) => t('performance.visits.' + key);
  const minutes = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const rows = (staffMetrics ?? []).map(staff => {
    // Earlier report versions use zero for both a measured zero and no samples.
    const timed = staff.duration_samples === undefined ? staff.average_service_time > 0 : staff.duration_samples > 0;
    return { ...staff, meanMinutes: timed ? staff.average_service_time : null };
  });
  const timedRows = rows.filter(row => row.meanMinutes !== null);

  return <Card>
    <CardHeader>
      <CardTitle className="text-lg flex items-center gap-2">
        <Users aria-hidden="true" className="h-5 w-5 text-muted-foreground" />
        {label('title')}
      </CardTitle>
      <CardDescription>{label('basis')}</CardDescription>
      <CardDescription>{label('attribution')}</CardDescription>
    </CardHeader>
    <CardContent>
      <Tabs defaultValue="metrics">
        <TabsList className="mb-4">
          <TabsTrigger value="metrics">{label('table')}</TabsTrigger>
          <TabsTrigger value="chart">{label('chart')}</TabsTrigger>
        </TabsList>
        <TabsContent value="metrics">
          <Table scrollLabel={label('title')}>
            <thead>
              <tr className="border-b">
                <th scope="col" className="text-left py-2 px-4 font-medium">{label('assignee')}</th>
                {['completed','timed','median','mean','noShows'].map(key =>
                  <th key={key} scope="col" className="text-center py-2 px-4 font-medium">{label(key)}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => <tr key={row.staff_id} className="border-b">
                <th scope="row" className="text-left font-normal py-3 px-4">{row.staff_name}</th>
                <td className="text-center py-3 px-4">{row.appointments_served}</td>
                <td className="text-center py-3 px-4">{row.duration_samples ?? '—'}</td>
                <td className="text-center py-3 px-4">{row.median_elapsed_minutes == null ? '—' : minutes.format(row.median_elapsed_minutes)}</td>
                <td className="text-center py-3 px-4">{row.meanMinutes == null ? '—' : minutes.format(row.meanMinutes)}</td>
                <td className="text-center py-3 px-4">{row.no_shows}</td>
              </tr>)}
              {rows.length === 0 && <tr>
                <td colSpan={6} className="text-center py-6 text-muted-foreground">{label('empty')}</td>
              </tr>}
            </tbody>
          </Table>
        </TabsContent>
        <TabsContent value="chart">
          {timedRows.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={timedRows} margin={{ top:5, right:30, left:20, bottom:5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="staff_name" /><YAxis />
                <Tooltip /><Legend />
                <Bar dataKey="median_elapsed_minutes" name={label('median')} fill="#047857" />
                <Bar dataKey="meanMinutes" name={label('mean')} fill="#6366f1" />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-center py-12 text-muted-foreground">{label('noTimed')}</p>}
        </TabsContent>
      </Tabs>
    </CardContent>
  </Card>;
}
