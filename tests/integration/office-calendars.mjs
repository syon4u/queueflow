import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {withCluster} from './cluster.mjs';

await withCluster(async ({pool, ids}) => {
  const company = randomUUID(), otherCompany = randomUUID(), second = randomUUID();
  const admin = randomUUID(), peer = randomUUID(), outsider = randomUUID(), power = randomUUID(), service = randomUUID();
  await pool.query("INSERT INTO locations(id,name,queue_status,max_capacity,capacity_buffer) VALUES ($1,'Second','open',10,0)",[second]);
  await pool.query("INSERT INTO services(id,name,duration,is_active) VALUES ($1,'Shared visit',30,true)",[service]);
  for (const [user,role] of [[admin,'admin'],[peer,'admin'],[outsider,'admin'],[power,'power_user']]) {
    await pool.query('INSERT INTO profiles(id) VALUES ($1)',[user]);
    await pool.query('INSERT INTO user_roles VALUES ($1,$2)',[user,role]);
  }
  await pool.query("INSERT INTO calendar_private.companies VALUES ($1,'Company A'),($2,'Company B')",[company,otherCompany]);
  await pool.query('INSERT INTO calendar_private.administrators VALUES ($1,$3),($1,$4),($2,$5),($1,$6)',[company,otherCompany,admin,peer,outsider,power]);
  await pool.query('INSERT INTO calendar_private.offices(location_id,company_id) VALUES ($1,$3),($2,$4)',[ids.site,second,company,otherCompany]);
  async function as(user, sql, params=[]) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(user ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
      if (user) await db.query("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:user})]);
      const {rows} = await db.query(sql,params);
      await db.query('COMMIT');
      return rows[0]?.value;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    finally { db.release(); }
  }
  const offices = user => as(user,'SELECT admin_calendar_offices() AS value');
  const change = (user,office,version,schedule,receipt=null) => as(user,'SELECT admin_office_calendar($1,$2,$3,$4) AS value',[office,version,schedule,receipt]);
  const book = (office,time,key=randomUUID(),walk=false) => as(null,
    "SELECT public_create_appointment_once($1,'Synthetic','Visitor','2025550167',p_service_id=>$2,p_location_id=>$3,p_scheduled_time=>$4,p_check_in=>$5) AS value",
    [key,service,office,time,walk]);
  const day = {open:'09:00',close:'17:00',walkUntil:'15:30'};
  const schedule = {zone:'America/New_York',finishByClose:true,week:Array(7).fill(day),dates:{'2099-07-04':null}};
  const key = randomUUID(), time = '2099-07-04T16:00:00Z';
  const prior = await book(ids.site,time,key);
  assert.deepEqual((await offices(admin)).map(o=>o.id),[ids.site]);
  assert.deepEqual((await offices(outsider)).map(o=>o.id),[second]);
  assert.deepEqual(await offices(power),[]);
  await assert.rejects(offices(null),/permission denied/);
  for (const user of [power,ids.staff,outsider]) await assert.rejects(change(user,ids.site,0,schedule),/Office calendar unavailable/);
  await assert.rejects(as(admin,'SELECT * FROM calendar_private.changes'),/permission denied/);
  await assert.rejects(change(admin,ids.site,0,{...schedule,zone:'Bogus/Zone'}),/time zone/);
  await assert.rejects(change(admin,ids.site,0,{...schedule,week:[null]}),/Invalid office hours/);
  await assert.rejects(change(admin,ids.site,0,{...schedule,dates:{'2099-02-30':null}}),/date\/time|out of range/);
  await assert.rejects(change(admin,ids.site,0,{...schedule,week:Array(7).fill({...day,walkUntil:'22:00'})}),/Invalid office hours/);
  const preview = await change(admin,ids.site,0,schedule);
  assert.deepEqual(preview.affected.map(a=>a.ticket),[prior.appointment_id.slice(-8).toUpperCase()]);
  await assert.rejects(change(peer,ids.site,0,schedule,preview.receipt),/Preview changed/);
  await book(ids.site,'2099-07-04T17:00:00Z');
  await assert.rejects(change(admin,ids.site,0,schedule,preview.receipt),/Preview changed/);
  assert.equal((await offices(admin))[0].revision,0);
  const updated = await change(admin,ids.site,0,schedule);
  const race = await Promise.allSettled([1,2].map(()=>change(admin,ids.site,0,schedule,updated.receipt)));
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual((await offices(admin))[0].schedule,schedule);
  assert.deepEqual((await pool.query('SELECT actor,revision,protected_bookings::int AS kept,previous_schedule FROM calendar_private.changes')).rows,
    [{actor:admin,revision:1,kept:2,previous_schedule:null}]);
  assert.equal((await book(ids.site,time,key)).appointment_id,prior.appointment_id);
  await assert.rejects(book(ids.site,time),/Outside office booking hours/);
  assert.equal((await book(second,time)).status,'scheduled');
  // July uses UTC-4. A 30-minute service ending exactly at closing is accepted.
  await book(ids.site,'2099-07-05T20:30:00Z');
  await assert.rejects(book(ids.site,'2099-07-05T20:31:00Z'),/Outside office booking hours/);
  await assert.rejects(book(ids.site,'2099-07-05T12:59:00Z'),/Outside office booking hours/);
  const customer = (await pool.query('SELECT customer_id FROM appointments WHERE id=$1',[prior.appointment_id])).rows[0].customer_id;
  const staffBook = t => as(ids.staff,"SELECT staff_book_existing_customer($1,$2,$3,$4,$5,NULL,NULL) AS value",[randomUUID(),customer,service,ids.site,t]);
  await staffBook('2099-01-05T14:00:00Z');
  await assert.rejects(staffBook('2099-01-05T13:59:00Z'),/Outside office booking hours/);
  const checked = await as(null,'SELECT public_check_in($1,$2) AS value',[prior.appointment_id,prior.confirmation_code]);
  assert.equal(checked.status,'checked_in');
  const noWalk = {...schedule,finishByClose:false,week:Array(7).fill({...day,walkUntil:null})};
  const next = await change(admin,ids.site,1,noWalk);
  await change(admin,ids.site,1,noWalk,next.receipt);
  await book(ids.site,'2099-07-05T20:59:00Z');
  await assert.rejects(book(ids.site,'2099-07-05T21:00:00Z'),/Outside office booking hours/);
  await assert.rejects(book(ids.site,'2099-01-05T15:00:00Z',randomUUID(),true),/Walk-ins are closed/);
  const accepts = async (s,t,walk) => (await pool.query('SELECT calendar_private.accepts($1,$2,30,$3) AS ok',[s,t,walk])).rows[0].ok;
  assert.equal(await accepts(schedule,'2099-07-05T19:29:59Z',true),true);
  assert.equal(await accepts(schedule,'2099-07-05T19:30:00Z',true),false);
  const dst = {...schedule,week:Array(7).fill({open:'00:00',close:'03:30',walkUntil:'03:30'})};
  assert.equal(await accepts(dst,'2030-03-10T06:59:00Z',false),true);
  assert.equal(await accepts(dst,'2030-03-10T07:01:00Z',false),false);
  for (const t of ['2030-11-03T05:30:00Z','2030-11-03T06:30:00Z']) assert.equal(await accepts(dst,t,false),true);
  console.log('PASS scoped calendars, denied actors, change preview, concurrent save, audit, protected booking/check-in/retry, both booking commands, second office, closures, cutoff and DST');
});
