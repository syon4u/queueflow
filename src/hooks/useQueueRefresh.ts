import { useEffect, useId, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

/** Refresh through the caller's existing access-controlled query, including after reconnect. */
export function useQueueRefresh(enabled: boolean, locationId: string | undefined, refresh: () => void) {
  const id = useId();
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    const channel = supabase.channel('queue-revisions-' + id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'queue_revisions',
        ...(locationId && { filter: 'location_id=eq.' + locationId }),
      }, () => latest.current())
      .subscribe(status => { if (status === 'SUBSCRIBED') latest.current(); });
    return () => { void supabase.removeChannel(channel); };
  }, [enabled, locationId, id]);
}
