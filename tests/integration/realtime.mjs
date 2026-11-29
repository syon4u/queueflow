// Local protocol adapter. PostgreSQL delivers committed revision rows; the real browser
// client joins through its normal Realtime channel. Hosted WAL/RLS delivery is a separate gate.
import assert from 'node:assert/strict';

export async function queueSockets(pool, origin, connected) {
  const db = await pool.connect();
  const clients = new Map();
  const blocked = new Set();
  const closing = new Map();
  let deliveries = 0;
  const appointmentSubscriptions = new Set();
  await db.query(`CREATE FUNCTION notify_test_revision() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_notify('test_revision', row_to_json(NEW)::text); RETURN NULL; END $$;
    CREATE TRIGGER fixture_notify AFTER INSERT OR UPDATE ON queue_revisions
    FOR EACH ROW EXECUTE FUNCTION notify_test_revision(); LISTEN test_revision`);
  db.on('notification', ({ payload }) => {
    const record = JSON.parse(payload);
    assert.deepEqual(Object.keys(record).sort(), ['location_id', 'revision']);
    for (const [ws, { context, channels }] of clients) {
      if (blocked.has(context)) continue;
      for (const [topic, bindings] of channels) {
        const ids = bindings.filter(b => !b.filter || b.filter === 'location_id=eq.' + record.location_id).map(b => b.id);
        if (!ids.length) continue;
        ws.send(JSON.stringify({ topic, event:'postgres_changes', payload: { ids, data: {
          schema:'public', table:'queue_revisions', type: record.revision === 1 ? 'INSERT' : 'UPDATE',
          columns:[], record, old_record:{}, commit_timestamp:new Date().toISOString(),
        } } }));
        deliveries++;
      }
    }
  });
  return {
    async attach(context) {
      await context.routeWebSocket('**/*', ws => {
        const url = new URL(ws.url());
        if (url.origin !== origin.replace('http:', 'ws:') || url.pathname !== '/realtime/v1/websocket' || !connected || blocked.has(context)) {
          ws.close(); return;
        }
        const channels = new Map();
        clients.set(ws, { context, channels });
        ws.onClose((code, reason) => {
          clients.delete(ws);
          // A half-open peer cannot finish the closing handshake until the
          // network returns. Keep the page-side socket in CLOSING until then.
          if (blocked.has(context)) closing.set(ws, { context, code, reason });
          else ws.close({ code, reason });
        });
        ws.onMessage(raw => {
          if (blocked.has(context)) return;
          const { ref, topic, event, payload } = JSON.parse(String(raw));
          let response = {};
          if (event === 'phx_join') {
            if (payload.config.postgres_changes.some(b => b.table === 'appointments')) appointmentSubscriptions.add(topic);
            const bindings = payload.config.postgres_changes.filter(b => b.schema === 'public' && b.table === 'queue_revisions')
              .map((b, i) => ({ ...b, id:i + 1 }));
            channels.set(topic, bindings);
            response = { postgres_changes:bindings };
          }
          if (event === 'phx_leave') channels.delete(topic);
          if (ref) ws.send(JSON.stringify({ ref, topic, event:'phx_reply', payload:{status:'ok', response} }));
        });
      });
    },
    silence(context) { blocked.add(context); },
    interrupt(context) {
      blocked.add(context);
      for (const [ws, client] of clients) {
        if (client.context !== context) continue;
        clients.delete(ws);
        ws.close({code:1012, reason:'Synthetic network interruption'});
      }
    },
    resume(context) {
      blocked.delete(context);
      for (const [ws, pending] of closing) {
        if (pending.context === context) {
          closing.delete(ws);
          ws.close({ code: pending.code, reason: pending.reason });
        }
      }
    },
    subscribed(context) {
      return [...clients.values()].some(client => client.context === context &&
        [...client.channels.values()].some(bindings => bindings.length > 0));
    },
    get deliveries() { return deliveries; },
    get appointmentSubscriptions() { return [...appointmentSubscriptions]; },
    async close() { closing.clear(); clients.clear(); await db.query('UNLISTEN *'); db.release(); },
  };
}
