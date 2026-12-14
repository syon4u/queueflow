import React from 'react';
import { useQueue } from '@/context/QueueContext';
import { useQueueCopy } from '@/components/staff/useQueueCopy';
import { Users, UserCheck, Clock, CheckCircle, XCircle } from 'lucide-react';

interface QueueStatsCardsProps {
  variant?: 'staff' | 'admin';
}

export const QueueStatsCards: React.FC<QueueStatsCardsProps> = ({ variant = 'staff' }) => {
  const { stats, customers } = useQueue();
  const copy = useQueueCopy();
  // The employee RPC returns active visits over 24 h and resolved visits
  // for the viewer's local day. Row searches do not change these counts.
  const metrics = [
    variant === 'admin' ? {
      title: "In Today's Queue", value: stats.totalCustomers, icon: Users,
      color: 'text-blue-800', description: 'Arrived or resolved today',
    } : {
      title: copy.serving, value: customers.filter(customer => customer.status === 'serving').length,
      icon: UserCheck, color: 'text-blue-800', description: copy.recent,
    },
    {title: copy.waiting, value: stats.waitingCustomers, icon: Clock, color: 'text-amber-800', description: copy.recent},
    {title: copy.today, value: stats.servedCustomers, icon: CheckCircle, color: 'text-green-800', description: copy.localDay},
    {title: copy.noShows, value: stats.noShowCustomers, icon: XCircle, color: 'text-red-800', description: copy.localDay},
  ];

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border shadow-sm lg:grid-cols-4">
      {metrics.map(({ title, value, icon: Icon, color, description }) => (
        <div key={title} className="min-w-0 bg-card p-3 sm:p-4">
          <dt className="flex items-center justify-between gap-1 text-sm font-medium">
            {title}
            <Icon className={'h-4 w-4 shrink-0 ' + color} aria-hidden />
          </dt>
          <dd>
            <span className="block text-2xl font-semibold tabular-nums">{value}</span>
            <span className="block text-xs text-slate-600">{description}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
};
