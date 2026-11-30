import { useTranslation } from 'react-i18next';
import type { QueueConnection } from '@/lib/queueRevisionFeed';

export function QueueConnectionNotice({ connection }: { connection: QueueConnection }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-queue-connection={connection} className="print:hidden">
      {(connection === 'polling' || connection === 'stale') && (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {t(connection === 'polling' ? 'common.queuePolling' : 'common.queueStale')}
        </p>
      )}
    </div>
  );
}
