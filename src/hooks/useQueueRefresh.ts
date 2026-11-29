import { useEffect, useRef, useState } from 'react';
import { queueRetryDelay, watchQueue, type QueueConnection } from '@/lib/queueRevisionFeed';

/** Re-read through this portal's authorized query. Coalesce bursts and retain one trailing read. */
export function useQueueRefresh(enabled: boolean, locationId: string | undefined, refresh: () => unknown) {
  const latest = useRef(refresh);
  const [state, setState] = useState<QueueConnection>('connecting');
  useEffect(() => { latest.current = refresh; }, [refresh]);
  useEffect(() => {
    setState('connecting');
    if (!enabled) return;
    let active = true;
    let pending = false;
    let reading = false;
    let failures = 0;
    let retryAfter = 0;
    let transport: QueueConnection = 'connecting';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canRead = () => active && !document.hidden && navigator.onLine && transport !== 'stale';

    function schedule() {
      if (canRead() && pending && !reading && timer === undefined) {
        timer = setTimeout(read, Math.max(100, retryAfter - Date.now()));
      }
    }

    async function read() {
      timer = undefined;
      if (!canRead()) return;
      pending = false;
      reading = true;
      try {
        const result = await latest.current();
        if (result && typeof result === 'object' && 'isError' in result && result.isError) {
          throw Error('Queue read unavailable');
        }
        failures = 0;
        retryAfter = 0;
      } catch {
        retryAfter = Date.now() + queueRetryDelay(failures++);
        pending = true;
      } finally {
        reading = false;
        if (active) {
          if (failures) setState('stale');
          else if (!pending) setState(transport);
          schedule();
        }
      }
    }

    const unsubscribe = watchQueue(locationId, (next, changed) => {
      if (next === 'live' && transport !== 'live') {
        // Recover promptly even if the previous transport or query was backed off.
        retryAfter = 0;
        clearTimeout(timer);
        timer = undefined;
      }
      transport = next;
      if (next !== 'live') setState(failures ? 'stale' : next);
      if (changed) pending = true;
      schedule();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled, locationId]);
  return enabled ? state : 'connecting';
}
