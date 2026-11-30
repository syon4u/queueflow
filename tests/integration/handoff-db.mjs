import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function verifyHandoff({pool,ids,query}) {
  const site=randomUUID(), service=randomUUID(), incumbent=randomUUID(), b=randomUUID(), c=randomUUID(), observer=randomUUID(), power=randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Handoff Office','Fixture','open',6,0,0)",[site]);
  await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'Handoff Desk',$2,13)",[service,site]);
  for (const actor of [incumbent,b,c,observer,power]) {
    await pool.query("INSERT INTO profiles(id,location_id,availability_status) VALUES ($1,$2,'available')",[actor,site]);
    await pool.query('INSERT INTO user_roles VALUES ($1,$2)',[actor,actor===power?'power_user':'staff']);
    if (actor!==observer) await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[actor,site]);
  }
  const book=async name=>query("public_create_appointment($1,'Fixture','2025550152',p_location_id=>$2,p_service_id=>$3,p_check_in=>true)",[name,site,service]);
  const x=await book('Handoff'), id=x.appointment_id;
  await query("staff_queue_transition($1,'call_customer')",[id],incumbent);
  const read=async ()=>(await pool.query('SELECT status,assigned_staff_id,start_time::text,handoff_version::int FROM appointments WHERE id=$1',[id])).rows[0];
  const before=await read();
  const take=(actor,from=incumbent,version=0)=>query('staff_take_over_visit($1,$2,$3,$4)',[id,from,before.start_time,version],actor);
  const shift=(actor,state)=>query('set_my_staff_availability($1)',[state],actor);
  await assert.rejects(take(b),/Handoff unavailable/);
  await shift(incumbent,'on_break');
  assert.deepEqual(await query('my_staff_office_ids()',[],observer),[]);
  assert.equal(await query('(SELECT count(*)::int FROM appointments WHERE id=$1)',[id],observer),0);
  assert.deepEqual(await query('staff_appointment_page()',[],observer),{total:0,counts:{},page:0,rows:[]});
  assert.equal(await query('(SELECT count(*)::int FROM customers WHERE first_name=$1)',['Handoff'],observer),0);
  const linked=(await pool.query('SELECT customer_id FROM appointments WHERE id=$1',[id])).rows[0].customer_id;
  // Use projected historical policies to check both positive and negative reads of receipt-bearing copies.
  for (const [table,column,value] of [
    ['appointment_history','appointment_id',id],['appointment_reminders','appointment_id',id],['queue_positions','appointment_id',id],
    ['voice_notifications','appointment_id',id],['notification_logs','appointment_id',id],['customer_surveys','appointment_id',id],
    ['customer_notes','customer_id',linked],['customer_communications','customer_id',linked],
    ['capacity_waitlist','location_id',site],['capacity_events','location_id',site],
  ]) {
    await pool.query('INSERT INTO '+table+'('+column+') VALUES ($1)',[value]);
    const count='(SELECT count(*)::int FROM '+table+' WHERE '+column+'=$1)';
    assert.equal(await query(count,[value],b),1,table+' visible in assigned office');
    assert.equal(await query(count,[value],observer),0,table+' hidden outside assigned office');
  }
  await assert.rejects(take(observer),/Handoff unavailable/);
  await assert.rejects(take(power),/Staff assignment required/);
  await assert.rejects(query("staff_queue_transition($1,'call_customer')",[id],power),/Ticket unavailable/);
  await assert.rejects(query('(SELECT count(*) FROM queue_private.staff_offices)',[],b),/permission denied/);
  await shift(b,'on_break');
  await assert.rejects(take(b),/Handoff unavailable/);
  await shift(b,'available');
  const busy=await book('Busy');
  await query("staff_queue_transition($1,'call_customer')",[busy.appointment_id],b);
  await assert.rejects(take(b),/Handoff unavailable/);
  await query("staff_queue_transition($1,'mark_served')",[busy.appointment_id],b);

  const customer=(await pool.query('SELECT customer_id FROM appointments WHERE id=$1',[id])).rows[0].customer_id;
  await assert.rejects(query('staff_book_existing_customer($1,$2,$3,$4,$5,NULL,NULL)',[randomUUID(),customer,service,site,'2040-03-01'],ids.staff));
  assert.equal(await query('staff_handoff_available($1)',[id],ids.staff),false);
  // An existing customer can have an authorized visit at each office. Office scope
  // must still reject an attempt to book that known customer at an unassigned site.
  await pool.query("INSERT INTO appointments(customer_id,location_id,service_id,status,scheduled_time) VALUES ($1,$2,$3,'completed','2032-02-01')",[customer,ids.site,ids.short]);
  assert.equal(await query('staff_knows_customer($1)',[customer],ids.staff),true);
  await assert.rejects(query('staff_book_existing_customer($1,$2,$3,$4,$5,NULL,NULL)',[randomUUID(),customer,service,site,'2040-03-02'],ids.staff),/row-level security/);
  await assert.rejects(query("staff_apply_appointment_action($1,'complete','in_progress',$2)",[id,before.start_time],ids.staff),/unavailable/);
  await pool.query("ALTER TABLE staff_actions ADD CONSTRAINT fixture_audit_failure CHECK (action_type<>'take_over_visit')");
  await assert.rejects(take(b),/fixture_audit_failure/);
  assert.deepEqual(await read(),before);
  await pool.query('ALTER TABLE staff_actions DROP CONSTRAINT fixture_audit_failure');
  const race=await Promise.allSettled([take(b),take(c)]);
  assert.equal(race.filter(r=>r.status==='fulfilled' && r.value).length,1);
  const winner=race[0].status==='fulfilled'?b:c;
  assert.equal(await take(winner),false);
  assert.deepEqual(await read(),{...before,assigned_staff_id:winner,handoff_version:1});

  await shift(winner,'on_break'); await shift(incumbent,'available');
  await take(incumbent,winner,1);
  const firstCall=(await pool.query("SELECT id FROM staff_actions WHERE resource_id=$1 AND action_type='call_customer'",[id])).rows[0].id;
  await assert.rejects(query('undo_staff_queue_transition($1)',[firstCall],incumbent),/changed/);
  await shift(incumbent,'on_break'); await shift(winner,'available');
  await assert.rejects(take(winner),/assignment changed/);
  await take(winner,incumbent,2);
  await query("staff_queue_transition($1,'mark_served')",[id],winner);
  assert.equal((await read()).status,'completed');
  const audit=(await pool.query("SELECT action_type FROM staff_actions WHERE resource_id=$1 ORDER BY created_at,id",[id])).rows.map(r=>r.action_type);
  assert.deepEqual(audit,['call_customer','take_over_visit','take_over_visit','take_over_visit','mark_served']);
  console.log('PASS explicit offices, zero grants for home-office metadata alone, no standalone Power User claim, busy/on-break refusal, audit rollback, racing and replayed transfers, stale round-trip takeover and undo protection');
}
