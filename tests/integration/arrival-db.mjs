import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function verifyKioskReceipts({pool,query,ids}) {
  const office = randomUUID(), service = randomUUID(), customer = randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Receipt Office','Fixture','open',1,0,0)",[office]);
  await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'Fixture', $2,16)",[service,office]);
  await pool.query("INSERT INTO customers(id,first_name,last_name) VALUES ($1,'Receipt','Holder')",[customer]);
  const reserve = async (id,time) => pool.query("INSERT INTO appointments(id,status,location_id,service_id,customer_id,scheduled_time) VALUES ($1,'scheduled',$2,$3,$4,$5)",
    [id,office,service,customer,time]);
  const a = randomUUID(), b = a.slice(0,8) + randomUUID().slice(8);
  await reserve(a,'2031-07-01'); await reserve(b,'2031-07-02');
  const issue = id => query('scheduled_arrival_receipt($1)',[id]);
  const arrive = (code,site=office) => query('kiosk_check_in($1,$2)',[site,code]);
  const [first, second, replay] = await Promise.all([issue(a),issue(b),issue(a)]);
  assert.equal(first,replay); assert.notEqual(first,second);
  assert.match(first,/^QF-ARRIVAL:1:[0-9a-f-]{36}$/);
  assert.ok(!first.includes(a));
  await assert.rejects(query('(SELECT token FROM queue_private.arrival_receipts LIMIT 1)'),/permission denied/);
  for (const bad of ['APT-' + a.slice(0,8),a,'CUST-00000000',null,'',first + 'extra']) {
    await assert.rejects(arrive(bad),/unavailable at this office/);
  }
  await assert.rejects(arrive(first,ids.site),/unavailable at this office/);
  const status = async id => (await pool.query('SELECT status,check_in_time FROM appointments WHERE id=$1',[id])).rows[0];
  assert.deepEqual(await status(a),{status:'scheduled',check_in_time:null});
  const [scan1,scan2] = await Promise.all([arrive(first),arrive(first)]);
  assert.deepEqual(scan1,{status:'checked_in',ticket_number:a.slice(-8).toUpperCase(),position:1});
  assert.deepEqual(scan2,scan1);
  const saved = await status(a);
  await query('public_check_in($1,$2)',[a,a]);
  assert.deepEqual(await status(a),saved);
  await assert.rejects(arrive(second),/at capacity/);
  assert.deepEqual(await status(b),{status:'scheduled',check_in_time:null});
  await pool.query("UPDATE appointments SET status='completed' WHERE id=$1",[a]);
  await assert.rejects(arrive(first),/completed and cannot be checked in/);
  await pool.query("UPDATE locations SET queue_status='closed' WHERE id=$1",[office]);
  await assert.rejects(arrive(second),/closed/);
  await pool.query("UPDATE appointments SET status='cancelled' WHERE id=$1",[b]);
  await assert.rejects(arrive(second),/cancelled and cannot be checked in/);
  await assert.rejects(issue(b),/Scheduled confirmation unavailable/);
  console.log('PASS opaque per-appointment receipt, concurrent issuance and scanning, same-customer collision refusal, office, capacity, closed and terminal guards');
}
