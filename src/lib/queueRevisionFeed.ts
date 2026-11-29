import { prepareRealtimeSession, supabase } from '@/integrations/supabase/client';

export type QueueConnection = 'connecting' | 'live' | 'polling' | 'stale';
type Listener = (connection: QueueConnection, refresh: boolean) => void;
type Feed = ReturnType<typeof startFeed>;

// Components in the same tab and location share a channel and a single probe.
// The feed retains only the opaque change token, never a query result.
const feeds = new Map<string | undefined, Feed>();
let sequence = 0;
const foreground = () => !document.hidden && navigator.onLine;

export function queueRetryDelay(exponent: number) {
  const interval = Math.min(3000 * 2 ** Math.min(exponent, 4), 27000);
  return interval + Math.random() * interval * 0.1;
}

function startFeed(locationId: string | undefined) {
  const listeners = new Set<Listener>();
  let connection: QueueConnection = 'connecting';
  let joined = false;
  let subscribing = false;
  let closed = false;
  let token: string | undefined;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout>;
  let request: AbortController | undefined;

  function announce(next: QueueConnection, refresh = false) {
    connection = next;
    for (const listener of listeners) listener(next, refresh);
  }

  function cancelProbe() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
  }

  function schedule(delay: number) {
    clearTimeout(timer);
    if (!closed && !joined && foreground()) {
      timer = setTimeout(probe, delay);
    }
  }

  async function probe() {
    if (closed || joined || !foreground() || request) return;
    void subscribe();
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const { data, error } = await supabase.rpc('queue_revision_token', { p_location: locationId ?? null })
        .abortSignal(controller.signal);
      if (request !== controller) return;
      if (error || typeof data !== 'string') throw Error('Revision unavailable');
      failures = 0;
      const changed = token !== data;
      token = data;
      announce('polling', changed);
    } catch {
      if (request !== controller) return;
      token = undefined;
      failures++;
      announce('stale');
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        schedule(queueRetryDelay(failures));
      }
    }
  }

  // After a missed heartbeat the browser may remain in CLOSING while it waits
  // for the peer. Inspect local socket state without sending any HTTP requests.
  function checkTransport() {
    if (!joined || closed || !foreground()) return;
    if (!supabase.realtime.isConnected()) {
      joined = false;
      token = undefined;
      announce('polling');
      schedule(0);
    } else {
      timer = setTimeout(checkTransport, 2000);
    }
  }

  function visibilityChanged() {
    cancelProbe();
    token = undefined;
    if (!navigator.onLine) announce('stale');
    if (!foreground()) return;
    if (joined) {
      checkTransport();
      if (joined) announce('live', true);
    } else schedule(0);
  }

  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('online', visibilityChanged);
  window.addEventListener('offline', visibilityChanged);
  schedule(3000); // Covers a socket that never receives a join response.
  const channel = supabase.channel('queue-revisions-' + ++sequence)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'queue_revisions',
      ...(locationId && { filter: 'location_id=eq.' + locationId }),
    }, () => { if (joined && foreground()) announce('live', true); });

  async function subscribe() {
    if (subscribing || closed) return;
    subscribing = true;
    try {
      await prepareRealtimeSession();
    } catch {
      subscribing = false; // Retry on the next foreground probe.
      return;
    }
    if (closed) return;
    channel.subscribe(status => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        joined = true;
        failures = 0;
        token = undefined;
        cancelProbe();
        announce(navigator.onLine ? 'live' : 'stale', foreground());
        checkTransport();
      } else if (joined || connection === 'connecting') {
        // Repeated socket errors must not restart a running HTTP backoff.
        joined = false;
        announce(navigator.onLine ? 'polling' : 'stale');
        schedule(0);
      }
    });
  }
  void subscribe();

  return {
    listen(listener: Listener) {
      listeners.add(listener);
      listener(navigator.onLine ? connection : 'stale', connection === 'live' && foreground());
      return () => listeners.delete(listener);
    },
    empty: () => listeners.size === 0,
    stop() {
      closed = true;
      cancelProbe();
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('online', visibilityChanged);
      window.removeEventListener('offline', visibilityChanged);
      void supabase.removeChannel(channel);
    },
  };
}

export function watchQueue(locationId: string | undefined, listener: Listener) {
  const feed = feeds.get(locationId) ?? startFeed(locationId);
  feeds.set(locationId, feed);
  const unsubscribe = feed.listen(listener);
  return () => {
    unsubscribe();
    if (feed.empty()) {
      feeds.delete(locationId);
      feed.stop();
    }
  };
}
