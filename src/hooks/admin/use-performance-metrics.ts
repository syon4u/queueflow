import { queryOptions, useQuery } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { localDayRange } from '@/lib/dateRanges';
import type { DailyMetric, ServiceMetric, StaffMetric } from '@/components/staff/performance/types';

export type { DailyMetric, ServiceMetric, StaffMetric } from '@/components/staff/performance/types';

interface PerformanceReport {
  daily: DailyMetric[];
  services: ServiceMetric[];
  staff: StaffMetric[];
}

function reportOptions(timeRange: string, locationId?: string) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return queryOptions({
    retry: (attempt, error) => !('code' in error && error.code === '42501') && attempt < 2,
    queryKey: ['performance-report', timeRange, timezone, locationId],
    queryFn: async () => {
      const { startDate, endDate } = getDateRange(timeRange);
      const { data, error } = await supabase.rpc('performance_report', {
        p_start: startDate, p_end: endDate, p_timezone: timezone, p_location: locationId,
      });
      if (error) throw error;
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
          !Array.isArray(data.daily) || !Array.isArray(data.services) || !Array.isArray(data.staff)) {
        throw new Error('Incomplete performance report');
      }
      return data as unknown as PerformanceReport;
    },
  });
}

export const usePerformanceReport = (period: string, location?: string) => useQuery(reportOptions(period, location));

function useReportMetrics<K extends keyof PerformanceReport>(section: K, period: string, location?: string) {
  return useQuery({ ...reportOptions(period, location), select: report => report[section] });
}

export const useStaffMetrics = (period: string, location?: string) => useReportMetrics('staff', period, location);
export const useServiceMetrics = (period: string, location?: string) => useReportMetrics('services', period, location);
export const useDailyMetrics = (period: string, location?: string) => useReportMetrics('daily', period, location);

// Helper function to get date range based on timeRange.
// Returns ISO strings with an explicit zone for `.gte(start)` / `.lt(end)`.
// "today" / "yesterday" are the browser's local calendar day (src/lib/dateRanges.ts);
// the previous zone-less 'yyyy-MM-ddT00:00:00' strings were read as UTC by Postgres.
function getDateRange(timeRange: string) {
  const today = new Date();
  let startDate: string;
  let endDate: string = today.toISOString();

  switch (timeRange) {
    case 'today': {
      const { start, end } = localDayRange(today);
      startDate = start.toISOString();
      endDate = end.toISOString();
      break;
    }
    case 'yesterday': {
      const { start, end } = localDayRange(subDays(today, 1));
      startDate = start.toISOString();
      endDate = end.toISOString();
      break;
    }
    case 'week':
      startDate = subDays(today, 7).toISOString();
      break;
    case 'month':
      startDate = subDays(today, 30).toISOString();
      break;
    case 'quarter':
      startDate = subDays(today, 90).toISOString();
      break;
    default:
      // Try to parse as number of days
    {
      const days = parseInt(timeRange) || 7;
      startDate = subDays(today, days).toISOString();
    }
  }

  return { startDate, endDate };
}
