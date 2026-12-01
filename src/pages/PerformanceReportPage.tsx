
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import DailyPerformanceChart from '@/components/staff/performance/DailyPerformanceChart';
import PerformanceHeader from '@/components/staff/performance/PerformanceHeader';
import ServiceMetricsCard from '@/components/staff/performance/ServiceMetricsCard';
import StaffPerformanceCard from '@/components/staff/performance/StaffPerformanceCard';
import SummaryMetrics from '@/components/staff/performance/SummaryMetrics';
import FeatureTrackingList from '@/components/admin/FeatureTrackingList';
import { ArrowLeft, BarChart3, Users, FileText, TrendingUp } from 'lucide-react';
import { usePerformanceReport } from '@/hooks/admin/use-performance-metrics';

const PerformanceReportPage = () => {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('summary');
  const [timeRange, setTimeRange] = useState('week');
  
  const { data: report, isLoading, isError: failed, error, refetch } = usePerformanceReport(timeRange);
  const missingScope = error?.message === 'Manager report location scope is not configured';
  const { staff: staffMetrics, services: serviceMetrics, daily: dailyMetrics } = report ?? {};
  const downloadReport = () => {
    if (!report || failed || isLoading) return;

    const jsonString = JSON.stringify({
      ...report,
      staff_duration_definition: {
        units: 'minutes',
        population: 'Completed visits with start_time and end_time and a nonnegative elapsed duration. Open visits are excluded.',
        attribution: 'The whole visit is grouped under the recorded assigned_staff_id, falling back to staff_id. Handoffs are not split.',
        interval: 'Elapsed time from start_time to end_time, including time left open overnight. No upper cutoff.',
        average_service_time: 'Arithmetic mean. The legacy numeric field is zero when there are no timed visits.',
        median_elapsed_minutes: 'Median of the same durations, or null for no timed visits.',
        duration_samples: 'Number of completed visits contributing to both duration statistics.',
      },
    });
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    // Create download link
    const a = document.createElement('a');
    a.href = url;
    a.download = `performance-report-${timeRange}-${format(new Date(), 'yyyy-MM-dd')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 0);
    
    toast({
      title: t('performance.downloaded'),
    });
  };
  
  
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header Bar - Matching Admin Portal Style */}
      <header className="sticky top-0 z-40 w-full border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/60">
        <div className="flex h-16 items-center px-6">
          {/* Left section */}
          <div className="flex items-center gap-4">
            <Button asChild variant="ghost" size="sm" className="gap-2">
              <Link to={role === 'admin' ? '/admin' : '/'} aria-label={t(role === 'admin' ? 'public.layout.adminPortal' : 'performance.home')}>
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">{t(role === 'admin' ? 'public.layout.adminPortal' : 'performance.home')}</span>
              </Link>
            </Button>
            
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded bg-bc-blue flex items-center justify-center">
                <BarChart3 className="text-white h-4 w-4" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg font-semibold text-gray-900">{t('performance.reports')}</h1>
              </div>
            </div>
          </div>

        </div>
      </header>

      {/* Main Content */}
      <div className="p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Performance Header */}
          <Card>
            <CardHeader>
              <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
                <div>
                  <CardTitle className="text-2xl font-bold text-gray-900">{t('performance.dashboardTitle')}</CardTitle>
                  <CardDescription>
                    {t('performance.dashboardDescription')}
                  </CardDescription>
                </div>
                
                <PerformanceHeader 
                  timeRange={timeRange}
                  setTimeRange={setTimeRange}
                  isLoading={isLoading || failed}
                  onDownload={downloadReport}
                />
              </div>
            </CardHeader>
          </Card>
          
          {/* Main Content Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <Card>
              <CardHeader className="pb-3">
                <TabsList className="grid w-full grid-cols-5 bg-gray-100">
                  <TabsTrigger value="summary" className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    <span className="sr-only sm:not-sr-only">{t('performance.tabs.summary')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="staff" className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    <span className="sr-only sm:not-sr-only">{t('performance.tabs.staff')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="services" className="flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    <span className="sr-only sm:not-sr-only">{t('performance.tabs.services')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="daily" className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4" />
                    <span className="sr-only sm:not-sr-only">{t('performance.tabs.daily')}</span>
                  </TabsTrigger>
                  {role === 'admin' && (
                    <TabsTrigger value="features" className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4" />
                      <span className="sr-only sm:not-sr-only">{t('performance.tabs.features')}</span>
                    </TabsTrigger>
                  )}
                </TabsList>
              </CardHeader>
              
              <CardContent>
                <ScrollArea className="h-[calc(100vh-300px)] pr-4">
                  {failed ? (
                    <div role="alert" className="p-6">
                      <p>{t(missingScope ? 'performance.unassignedScope' : 'performance.loadError')}</p>
                      {!missingScope && <Button variant="outline" onClick={() => void refetch()}>{t('public.booking.retry')}</Button>}
                    </div>
                  ) : isLoading ? (
                    <div className="flex justify-center py-12">
                      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-bc-blue"></div>
                    </div>
                  ) : (
                    <>
                      <TabsContent value="summary" className="mt-0 space-y-6">
                        {!dailyMetrics?.length && <p role="status">{t('performance.emptyScope')}</p>}
                        <SummaryMetrics 
                          dailyMetrics={dailyMetrics}
                          staffMetrics={staffMetrics}
                          serviceMetrics={serviceMetrics}
                        />
                      </TabsContent>
                      
                      <TabsContent value="staff" className="mt-0">
                        <StaffPerformanceCard staffMetrics={staffMetrics} />
                      </TabsContent>
                      
                      <TabsContent value="services" className="mt-0">
                        <ServiceMetricsCard serviceMetrics={serviceMetrics} />
                      </TabsContent>
                      
                      <TabsContent value="daily" className="mt-0">
                        <Card>
                          <CardHeader>
                            <CardTitle className="text-xl font-semibold">
                              Daily Performance Trends
                            </CardTitle>
                            <CardDescription>
                              Appointment volumes and wait times over time
                            </CardDescription>
                          </CardHeader>
                          <CardContent>
                            <DailyPerformanceChart dailyMetrics={dailyMetrics} />
                          </CardContent>
                        </Card>
                      </TabsContent>
                      
                      {role === 'admin' && (
                        <TabsContent value="features" className="mt-0">
                          <FeatureTrackingList />
                        </TabsContent>
                      )}
                    </>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </Tabs>
        </div>
      </div>
    </div>
  );
};

export default PerformanceReportPage;
