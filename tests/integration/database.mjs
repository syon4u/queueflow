import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { verifyCatalogPreflight } from './catalog-preflight.mjs';
import { verifyPublication } from './publication.mjs';
import { verifyKioskReceipts } from './arrival-db.mjs';
import { verifyHandoff } from './handoff-db.mjs';
import { verifyStaffCommands } from './staff-commands.mjs';
import { withCluster } from './cluster.mjs';

await withCluster(async ({ pool, ids }) => {
  const signedUp = randomUUID();
  await pool.query('INSERT INTO auth.users VALUES ($1,$2,$3)', [signedUp, 'signup@example.invalid', { role:'admin' }]);
  assert.deepEqual((await pool.query('SELECT role FROM user_roles WHERE user_id=$1', [signedUp])).rows, [{ role:'customer' }]);
  assert.deepEqual((await pool.query('SELECT status,availability_status FROM profiles WHERE id=$1',[signedUp])).rows,
    [{status:'active',availability_status:'unavailable'}]);
  console.log('PASS signup assigned customer through database trigger');
  // Each operation leases its own connection and commits as its actual API role.
  async function query(sql, args = [], actor) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(actor ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
      if (actor) await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: actor })]);
      const result = await db.query('SELECT ' + sql + ' AS value', args);
      await db.query('COMMIT');
      return result.rows[0].value;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally { db.release(); }
  }
  const reportArgs = ['2030-01-01T00:00:00Z','2031-01-01T00:00:00Z','America/New_York',ids.site];
  const report = 'performance_report($1,$2,$3,$4)';
  await assert.rejects(query(report, reportArgs), /permission denied/);
  await assert.rejects(query(report, reportArgs, signedUp), /Employee assignment required/);
  assert.deepEqual(await query(report,[...reportArgs.slice(0,3),randomUUID()],ids.staff),{staff:[], services:[], daily:[]});
  const manager = randomUUID();
  await pool.query('INSERT INTO profiles(id,location_id) VALUES ($1,$2)',[manager,ids.site]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'manager')",[manager]);
  for (const filter of [null,ids.site,randomUUID()]) {
    await assert.rejects(query(report,[...reportArgs.slice(0,3),filter],manager), /Manager report location scope/);
  }
  const dual = randomUUID();
  await pool.query('INSERT INTO profiles(id) VALUES ($1)', [dual]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'staff'), ($1,'manager')",[dual]);
  assert.deepEqual(await query(report,reportArgs,dual),{daily:[],staff:[],services:[]});
  assert.deepEqual(await query('public.current_account_roles()', [], dual), ['manager','staff']);
  assert.deepEqual(await query('public.current_account_roles()', [], signedUp), ['customer']);
  assert.equal(await query('(SELECT count(*)::int FROM user_roles)', [], dual), 0);
  await assert.rejects(query('public.current_account_roles()'), /permission denied/);
  console.log('PASS caller-only roles with direct role-directory reads restricted');
  for (const assignment of ['customer','manager','power_user']) {
    const actor = randomUUID();
    await pool.query('INSERT INTO profiles(id) VALUES ($1)', [actor]);
    await pool.query('INSERT INTO user_roles VALUES ($1,$2)', [actor,assignment]);
    await assert.rejects(query('set_my_staff_availability($1)', ['available'], actor), /Staff assignment required/);
  }
  await assert.rejects(query('set_my_staff_availability($1)', ['available']), /permission denied/);
  await assert.rejects(query('set_my_staff_availability($1)', ['admin'], ids.staff), /Invalid availability/);
  await query('set_my_staff_availability($1,$2)', ['on_break','Fixture'], ids.staff);
  const beforeRetry = await pool.query('SELECT unavailable_since FROM profiles WHERE id=$1',[ids.staff]);
  await query('set_my_staff_availability($1,$2)', ['on_break','Fixture'], ids.staff);
  const afterRetry = await pool.query('SELECT unavailable_since FROM profiles WHERE id=$1',[ids.staff]);
  assert.deepEqual(afterRetry.rows,beforeRetry.rows);
  assert.equal((await pool.query('SELECT availability_status FROM profiles WHERE id=$1',[ids.other])).rows[0].availability_status,'available');
  await query('set_my_staff_availability($1)', ['available'], ids.staff);
  assert.equal((await pool.query('SELECT unavailable_since FROM profiles WHERE id=$1',[ids.staff])).rows[0].unavailable_since,null);
  console.log('PASS staff-only self availability, idempotent start and timestamp cleanup');
  const create = (key, name, service = ids.long, walk = false, time = null) => query(
    "public_create_appointment_once($1,$2,'Fixture','5550101000',p_service_id=>$3,p_location_id=>$4,p_check_in=>$5,p_scheduled_time=>$6)",
    [key, name, service, ids.site, walk, time]);
  const check = a => query('public_check_in($1,$2)', [a.appointment_id, a.confirmation_code]);
  const find = a => query('public_find_appointment(p_code=>$1)', [a.confirmation_code]);
  const board = () => query('public_signage_board($1)', [ids.site]);
  const staff = (a, action, actor) => query('staff_queue_transition($1,$2)', [a.appointment_id, action], actor);
  const count = async (table) => Number((await pool.query('SELECT count(*) FROM ' + table)).rows[0].count);
  const key = randomUUID(), slot = '2030-11-03T01:30:00-04:00';
  const bookings = await Promise.all(Array.from({ length: 8 }, () => create(key, 'Alpha', ids.long, false, slot)));
  assert.equal(await query('(SELECT count(*)::int FROM public.queue_revisions)'), 1);
  assert.equal(await query("has_table_privilege(current_user, 'public.queue_revisions', 'update')"), false);
  assert.equal(await query("has_table_privilege(current_user, 'public.queue_revisions', 'insert')", [], ids.staff), false);
  assert.deepEqual((await pool.query("SELECT attname FROM pg_attribute WHERE attrelid='public.queue_revisions'::regclass AND attnum > 0 ORDER BY attnum")).rows.map(r => r.attname), ['location_id','revision']);
  const visibleToken = await query('public.queue_revision_token(NULL)');
  assert.match(visibleToken, /^[0-9a-f]{32}$/);
  assert.equal(await query('public.queue_revision_token($1)', [ids.site]), visibleToken);
  const emptyToken = await query('public.queue_revision_token($1)', [randomUUID()]);
  // Temporarily restrict only the disposable role fixture. A caller denied the row
  // must see the exact empty token even while another caller can see a revision.
  await pool.query('CREATE POLICY fixture_hidden_revision ON queue_revisions AS RESTRICTIVE FOR SELECT TO anon USING (false)');
  try {
    assert.equal(await query('public.queue_revision_token(NULL)'), emptyToken);
    assert.equal(await query('public.queue_revision_token(NULL)', [], ids.staff), visibleToken);
  } finally { await pool.query('DROP POLICY fixture_hidden_revision ON queue_revisions'); }
  console.log('PASS public signal contains location and revision only, API roles read-only, polling token respects caller RLS');
  const first = bookings[0];
  assert.equal(new Set(bookings.map(a => a.appointment_id)).size, 1);
  assert.equal(await count('appointments'), 1);
  assert.equal(await count('customers'), 1);
  assert.equal((await create(key, 'Alpha', ids.long, false, '2030-11-03T05:30:00Z')).appointment_id, first.appointment_id);
  await assert.rejects(create(key, 'Changed', ids.long, false, slot), /different booking/);
  const slotRace = await Promise.allSettled([1, 2].map(() => create(randomUUID(), 'Alpha', ids.long, false, slot)));
  assert.equal(slotRace.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(slotRace.find(r => r.status === 'rejected').reason.message, /slot is full/);
  assert.equal(await count('queue_private.booking_requests'), 2);
  console.log('PASS same-key race, conflict, equivalent instants, two-seat slot and failed receipt rollback');
  await assert.rejects(query('public_check_in($1,$2)', [first.appointment_id, 'wrong']), /does not match/);
  const arrivals = await Promise.all(Array.from({ length: 6 }, () => check(first)));
  assert.equal(new Set(arrivals.map(a => a.check_in_time)).size, 1);
  assert.equal(arrivals[0].position, 1);
  const walkKey = randomUUID();
  const walk = await create(walkKey, 'Beta', ids.short, true);
  assert.equal((await create(walkKey, 'Beta', ids.short, true)).appointment_id, walk.appointment_id);
  assert.equal(walk.position, 2);
  assert.equal(walk.estimated_wait_minutes, 37);
  await assert.rejects(create(randomUUID(), 'Overflow', ids.short, true), /at capacity/);
  assert.equal((await board()).capacity.current, 2);
  const offShift = randomUUID();
  await pool.query("INSERT INTO profiles(id,status) VALUES ($1,'active')",[offShift]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'staff')",[offShift]);
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[offShift,ids.site]);
  await assert.rejects(staff(first,'call_customer',offShift), /Mark yourself available/);
  await pool.query('UPDATE profiles SET availability_status = NULL WHERE id=$1',[offShift]);
  await assert.rejects(staff(first,'call_customer',offShift), /Mark yourself available/);
  assert.equal((await find(first)).status,'checked_in');
  console.log('PASS new and legacy unstarted clerk shifts cannot claim the waiting ticket');
  await assert.rejects(staff(first,'call_customer', null), /permission denied/);
  await assert.rejects(staff(first,'call_customer', randomUUID()), /unavailable/);
  await query('set_my_staff_availability($1)', ['on_break'], ids.staff);
  await assert.rejects(staff(first,'call_customer',ids.staff), /Mark yourself available/);
  await query('set_my_staff_availability($1)', ['available'], ids.staff);
  await query('set_my_staff_availability($1)', ['available'], dual);
  await assert.rejects(staff(walk,'call_customer',ids.staff), /earlier ticket/);
  await pool.query("ALTER TABLE staff_actions ADD CONSTRAINT synthetic_failure CHECK (action_type <> 'call_customer')");
  await assert.rejects(staff(first,'call_customer',ids.staff), /synthetic_failure/);
  assert.equal((await find(first)).status, 'checked_in');
  await pool.query("ALTER TABLE staff_actions DROP CONSTRAINT synthetic_failure");
  const actors = [ids.staff, ids.other];
  const claims = await Promise.allSettled(actors.map(actor => staff(first,'call_customer',actor)));
  assert.equal(claims.filter(r => r.status === 'fulfilled').length, 1);
  const winner = actors[claims.findIndex(r => r.status === 'fulfilled')];
  await assert.rejects(staff(first,'mark_served', actors.find(id => id !== winner)), /not being served by you/);
  await assert.rejects(staff(walk,'call_customer',winner), /current ticket/);
  assert.equal((await board()).queue.waiting[0].position, 2);
  assert.equal((await find(walk)).estimated_wait_minutes, 37);
  const served = await Promise.all([staff(first,'mark_served',winner),staff(first,'mark_served',winner)]);
  assert.deepEqual(served.sort(), [false,true]);
  assert.equal(await count('staff_actions'), 2);
  await assert.rejects(check(first), /completed/);
  const next = await find(walk);
  assert.equal(next.position, 1);
  assert.equal(next.estimated_wait_minutes, 0);
  assert.equal((await board()).capacity.current, 1);
  assert.equal((await query('public_queue_snapshot($1)',[ids.site])).estimated_wait_minutes, 8);
  console.log('PASS idempotent check-in, buffered capacity, staff ownership and atomic audit, signage rank and 37/8-minute workload');
  await pool.query(`INSERT INTO capacity_settings(location_id,service_id,day_of_week,hour_of_day,max_capacity)
    VALUES($1,$2,extract(dow FROM now()), extract(hour FROM now()),1)`, [ids.site,ids.short]);
  await assert.rejects(create(randomUUID(), 'Throttled',ids.short,true), /at capacity/);
  const completedAction = (await pool.query("SELECT id FROM staff_actions WHERE action_type='mark_served'")).rows[0].id;
  const undo = () => query('undo_staff_queue_transition($1)', [completedAction], winner);
  assert.deepEqual((await Promise.all([undo(),undo()])).sort(), [false,true]);
  assert.equal((await board()).capacity.current, 2);
  await staff(first,'mark_no_show',winner);
  assert.equal((await find(walk)).estimated_wait_minutes,0);
  console.log('PASS concurrent undo recorded once, capacity restored and no-show released the seat');
  const lastSeat = await Promise.allSettled([1,2].map(() => create(randomUUID(),'Gamma',ids.long,true)));
  assert.equal(lastSeat.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(lastSeat.find(r => r.status === 'rejected').reason.message, /at capacity/);
  await assert.rejects(query('(SELECT count(*) FROM queue_private.booking_requests)'), /permission denied/);
  assert.equal(await query('(SELECT count(*)::int FROM appointments)'), 0);
  const legacy = await query("public_create_appointment('Legacy','Fixture','5550101002',p_location_id=>$1,p_service_id=>$2)",[ids.site,ids.long]);
  assert.equal(legacy.status,'scheduled');
  const directInsert = () => pool.query(`INSERT INTO appointments(customer_id,service_id,location_id,scheduled_time,status)
    SELECT customer_id,service_id,location_id,scheduled_time,'scheduled' FROM appointments WHERE id=$1`, [first.appointment_id]);
  // The no-show freed one of the original two reservations.
  assert.equal((await directInsert()).rowCount, 1);
  await assert.rejects(directInsert(), /slot is full/);
  await query('public_cancel_appointment($1,$2)', [legacy.appointment_id, legacy.confirmation_code]);
  await assert.rejects(check(legacy), /cancelled/);
  console.log('PASS failed audit rolled back the transition and cancellation prevented stale check-in');
  console.log('PASS configured hourly limit, last-seat race, private receipts, anonymous RLS and legacy booking signature');
  const incoming = '+12025550107';
  const sid = () => 'SM' + randomUUID().replaceAll('-', '');
  async function sms(messageId, body) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SET LOCAL ROLE service_role');
      const result = await db.query('SELECT public.process_verified_sms($1,$2,$3) AS reply', [messageId,incoming,body]);
      await db.query('COMMIT');
      return result.rows[0].reply;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  const addSmsBooking = date => query("public_create_appointment('SMS','Fixture','(202) 555-0107',p_service_id=>$1,p_location_id=>$2,p_scheduled_time=>$3)", [ids.long, ids.site, date]);
  const smsTicket = await addSmsBooking('2040-03-15T09:00:00Z');
  assert.match(await sms(sid(),'R'), /2040-03-15 09:00 UTC/);
  // Existing authorized customer updates also maintain the SMS lookup index.
  const editor = await pool.connect();
  try {
    await editor.query('BEGIN');
    await editor.query('SET LOCAL ROLE authenticated');
    await editor.query("SELECT set_config('request.jwt.claims', $1, true)",[JSON.stringify({sub:ids.staff})]);
    const changed = await editor.query("UPDATE customers SET phone=$2 WHERE phone=$1", ['(202) 555-0107','+1 202-555-0107']);
    assert.equal(changed.rowCount, 1);
  } finally { await editor.query('ROLLBACK'); editor.release(); }
  const delaySid = sid();
  await Promise.all([sms(delaySid,'LATE 10'),sms(delaySid,'LATE 10')]);
  const notes = (await pool.query('SELECT notes FROM appointments WHERE id=$1',[smsTicket.appointment_id])).rows[0].notes;
  assert.equal(notes.match(/10 minute delay/g).length,1);
  await assert.rejects(sms(delaySid,'CANCEL'), /Message receipt conflict/);
  const cancelSid = sid();
  const cancelled = await sms(cancelSid,'CANCEL');
  assert.match(cancelled,/has been cancelled/);
  const second = await addSmsBooking('2040-03-16T09:00:00Z');
  assert.equal(await sms(cancelSid,'CANCEL'),cancelled);
  assert.equal((await find(second)).status,'scheduled');
  await addSmsBooking('2040-03-17T09:00:00Z');
  assert.match(await sms(sid(),'CANCEL'),/confirmation code/);
  await assert.rejects(query('process_verified_sms($1,$2,$3)',[sid(),incoming,'R']),/permission denied/);
  await assert.rejects(query('process_verified_sms($1,$2,$3)',[sid(),incoming,'R'],ids.staff),/permission denied/);
  await verifyStaffCommands({pool,ids,query});
  await verifyPublication(pool);
  await verifyCatalogPreflight(pool);
  await verifyKioskReceipts({pool,query,ids});
  await verifyHandoff({pool,query,ids});
  console.log('PASS SMS role isolation, unique appointment match, simultaneous redelivery and cancellation replay across bookings');

});
