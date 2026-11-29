import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withCluster } from './cluster.mjs';

async function reserve(pool, ids, key) {
  const sql = "SELECT public_create_appointment_once($1,'Backup','Fixture','2025550161',p_service_id=>$2,p_location_id=>$3,p_check_in=>true) AS ticket";
  return (await pool.query(sql,[key, ids.long, ids.site])).rows[0].ticket;
}

async function saveReceipt(pool, ids) {
  const key = randomUUID();
  const ticket = await reserve(pool, ids, key);
  const revision = (await pool.query('SELECT revision FROM queue_revisions WHERE location_id=$1',[ids.site])).rows[0].revision;
  return { key, ticket, revision };
}

async function verifyReceipt(pool, ids, { key, ticket, revision }) {
  const client = await pool.connect();
  try {
    await client.query('SET ROLE anon');
    const replay = await reserve(client, ids, key);
    assert.equal(replay.appointment_id, ticket.appointment_id);
    assert.equal(replay.confirmation_code, ticket.confirmation_code);
    assert.equal(replay.position, 1);
    assert.equal((await client.query('SELECT count(*) FROM appointments')).rows[0].count, '0');
    await assert.rejects(client.query('SELECT * FROM queue_private.booking_requests'), /permission denied/);
    assert.equal((await client.query('SELECT revision FROM queue_revisions WHERE location_id=$1',[ids.site])).rows[0].revision,revision);
    await client.query('RESET ROLE');
    await client.query('SET ROLE authenticated');
    await client.query("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:ids.staff})]);
    await client.query("SELECT staff_queue_transition($1,'call_customer')",[ticket.appointment_id]);
    await client.query("SELECT staff_queue_transition($1,'mark_served')",[ticket.appointment_id]);
  } finally { client.release(true); }
  const rows = await pool.query('SELECT status FROM appointments');
  assert.deepEqual(rows.rows,[{status:'completed'}]);
  const audit = await pool.query('SELECT action_type FROM staff_actions WHERE resource_id=$1 ORDER BY created_at',[ticket.appointment_id]);
  assert.deepEqual(audit.rows.map(action=>action.action_type),['call_customer','mark_served']);
  assert.ok(BigInt((await pool.query('SELECT revision FROM queue_revisions WHERE location_id=$1',[ids.site])).rows[0].revision)>BigInt(revision));
}

await withCluster(({pool, ids}) => saveReceipt(pool, ids), verifyReceipt);

await withCluster(async () => undefined, verifyReceipt, async (pool, ids, markPoint) => {
  const saved = await saveReceipt(pool, ids);
  await markPoint();
  await reserve(pool, ids, randomUUID());
  assert.equal((await pool.query('SELECT count(*) FROM appointments')).rows[0].count,'2');
  return saved;
});
console.log('PASS recovered exactly the saved receipt, excluded the later transaction, and preserved permissions, audit and revisions');
