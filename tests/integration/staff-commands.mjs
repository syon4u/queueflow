import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function verifyStaffCommands({pool,ids,query}) {
  const office=randomUUID(), service=randomUUID(), customer=randomUUID(), ticket=randomUUID(), power=randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Command Office','Test','open',2,1,0)",[office]);
  await pool.query("INSERT INTO services(id,name,location_id,duration,max_appointments_per_slot) VALUES ($1,'Desk',$2,8,1)",[service,office]);
  await pool.query("INSERT INTO customers(id,first_name,last_name,phone) VALUES ($1,'Desk','Fixture','2025550188')",[customer]);
  await pool.query('INSERT INTO profiles(id) VALUES ($1)',[power]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'power_user')",[power]);
  for (const clerk of [ids.staff,ids.other]) {
    await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[clerk,office]);
  }
  await pool.query("INSERT INTO appointments(customer_id,service_id,location_id,status,scheduled_time) VALUES ($1,$2,$3,'completed','2030-02-01')",[customer,service,office]);
  const args=[ticket,customer,service,office,'2045-03-03T10:00:00Z',null,'Fixture'];
  const book=(values=args,actor=ids.staff)=>query('staff_book_existing_customer($1,$2,$3,$4,$5,$6,$7)',values,actor);
  const act=(action,status,time,actor=ids.staff)=>query('staff_apply_appointment_action($1,$2,$3,$4)',[ticket,action,status,time],actor);
  const stamp=async col=>(await pool.query('SELECT '+col+'::text AS value FROM appointments WHERE id=$1',[ticket])).rows[0].value;
  await assert.rejects(book(args,power),/Staff assignment/);
  await assert.rejects(query('staff_book_existing_customer($1,$2,$3,$4,$5,$6,$7)',args),/permission denied/);
  assert.deepEqual(await Promise.all([book(),book(),book()]),[ticket,ticket,ticket]);
  await assert.rejects(book([...args.slice(0,6),'Changed']),/different booking/);
  await assert.rejects(book([randomUUID(),...args.slice(1)]),/slot is full/);
  await assert.rejects(act('check_in','scheduled',args[4],power),/Staff assignment/);
  assert.deepEqual((await Promise.all([act('check_in','scheduled',args[4]),act('check_in','scheduled',args[4])])).sort(),[false,true]);
  const arrival=await stamp('check_in_time');
  await act('start','checked_in',arrival);
  const started=await stamp('start_time');
  await assert.rejects(act('pause','in_progress',started,ids.other),/not being served by you/);
  await assert.rejects(act('cancel','in_progress',started,ids.other),/not being served by you/);
  await act('pause','in_progress',started);
  await assert.rejects(act('start','checked_in',arrival),/Appointment changed/);
  await act('start','checked_in',await stamp('check_in_time'));
  await assert.rejects(act('pause','in_progress',started),/Appointment changed/);
  const current=await stamp('start_time');
  await act('complete','in_progress',current);
  assert.equal(await act('complete','in_progress',current),false);
  await assert.rejects(act('cancel','in_progress',current),/Appointment changed/);
  assert.equal(await book(),ticket);
  const audit=await pool.query('SELECT action_type, count(*)::int AS n FROM staff_actions WHERE resource_id=$1 GROUP BY action_type',[ticket]);
  assert.deepEqual(Object.fromEntries(audit.rows.map(a=>[a.action_type,a.n])),{book_appointment:1,check_in:1,call_customer:2,pause:1,mark_served:1});
  await assert.rejects(query("employee_daily_queue('UTC')"),/permission denied/);
  await assert.rejects(query('staff_appointment_page()',[],power),/Staff assignment/);
  const day = await query("employee_daily_queue('UTC')",[],ids.staff);
  assert.equal(day.filter(a=>a.id===ticket).length,1);
  console.log('PASS staff booking race, capacity, receipt, role and owner checks, pause/restart, stale action rejection and atomic audits');
}
