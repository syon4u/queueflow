
// Types for metrics data
export interface StaffMetric {
  staff_id: string;
  staff_name: string;
  appointments_served: number;
  average_service_time: number;
  /** Available after the elapsed-visit reporting migration. */
  duration_samples?: number;
  median_elapsed_minutes?: number | null;
  no_shows: number;
}

export interface ServiceMetric {
  service_id: string;
  service_name: string;
  appointments_count: number;
  wait_samples: number;
  average_wait_time: number;
}

export interface DailyMetric {
  date: string;
  /** Appointments scheduled that day (local day), any status. */
  appointments: number;
  wait_time: number;
  /** Completed that day, by end_time (fallback updated_at). */
  completed: number;
  /** Marked no_show that day, by updated_at. */
  no_shows: number;
}

export interface TimePeriodOption {
  value: string;
  label: string;
  days: number;
}

export interface PerformanceHeaderProps {
  timeRange: string;
  setTimeRange: (value: string) => void;
  isLoading: boolean;
  onDownload: () => void;
}

export interface DailyPerformanceChartProps {
  dailyMetrics: DailyMetric[] | undefined;
}

export interface StaffPerformanceCardProps {
  staffMetrics: StaffMetric[] | undefined;
}

export interface ServiceMetricsCardProps {
  serviceMetrics: ServiceMetric[] | undefined;
}

export interface SummaryMetricsProps {
  dailyMetrics: DailyMetric[] | undefined;
  staffMetrics: StaffMetric[] | undefined;
  serviceMetrics: ServiceMetric[] | undefined;
}
