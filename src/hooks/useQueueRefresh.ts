import { useEffect, useId, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

/** Refresh through the caller's existing access-controlled query, including after reconnect. */
export function useQueueRefresh(enabled: boolean, locationId: string | undefined, refresh: () => unknown) {
  const id = useId();
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    // A kiosk burst can commit many revisions before a single read completes.
    // Keep one trailing read so the last commit is observed even under load.
    let active = true;
    let pending = false;
    let reading = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (!active) return;
      pending = true;
      if (reading || timer !== undefined) return;
      timer = setTimeout(async () => {
        timer = undefined;
        pending = false;
        reading = true;
        try { await latest.current(); }
        catch { /* The query retains its error state and polling retries. */ }
        finally {
          reading = false;
          if (pending) schedule();
        }
      }, 100);
    };
    const channel = supabase.channel('queue-revisions-' + id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'queue_revisions',
        ...(locationId && { filter: 'location_id=eq.' + locationId }),
      }, schedule)
      .subscribe(status => { if (status === 'SUBSCRIBED') schedule(); });
    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [enabled, locationId, id]);
}
