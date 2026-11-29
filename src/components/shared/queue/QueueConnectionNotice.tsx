import { useTranslation } from 'react-i18next';
import type { QueueConnection } from '@/lib/queueRevisionFeed';

export function QueueConnectionNotice({ connection }: { connection: QueueConnection }) {
  const { t } = useTranslation();
  if (connection !== 'polling' && connection !== 'stale') return null;
  return <p role="status" data-queue-connection={connection}
    className="print:hidden rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
    {t(connection === 'polling' ? 'common.queuePolling' : 'common.queueStale')}
  </p>;
}
