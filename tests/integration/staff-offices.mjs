import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function checkStaffOffices({page,pool,ids}) {
  const east=randomUUID(), service=randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'East Office','Synthetic','open',5,1,0)",[east]);
  await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'East Review',$2,19)",[service,east]);
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[ids.other,east]);
  const customer=randomUUID();
  await pool.query("INSERT INTO customers(id,first_name,last_name) VALUES ($1,'East','Visitor')",[customer]);
  await pool.query("INSERT INTO appointments(customer_id,location_id,service_id,status,scheduled_time,end_time) VALUES ($1,$2,$3,'completed',now()-interval '4 days',now()-interval '4 days')",[customer,east,service]);
  const [a,b]=await Promise.all([page('/staff',ids.staff),page('/staff',ids.other)]);
  const picker = tab=>tab.getByLabel('Queue office',{exact:true});
  await picker(a).waitFor();
  assert.deepEqual(await picker(a).locator('option').allTextContents(),['Synthetic Office']);
  await picker(b).selectOption(ids.site);
  const createWalk = async (name,phone) => (await pool.query(
    "SELECT public_create_appointment_once($1,$2,'Fixture',$3,p_location_id=>$4,p_service_id=>$5,p_check_in=>true) AS a",
    [randomUUID(),name,phone,ids.site,ids.short])).rows[0].a;
  const x=await createWalk('Handoff','2025550147');
  const call = tab=>tab.getByRole('button',{name:'Call Next Customer',exact:true});
  const serve = tab=>tab.getByRole('button',{name:'Mark Served',exact:true});
  await a.getByRole('row').filter({hasText:'Handoff Fixture'}).waitFor();
  await call(a).click();
  await serve(a).waitFor();
  const saved = async id=>(await pool.query('SELECT id,status,assigned_staff_id,check_in_time::text,start_time::text,handoff_version FROM appointments WHERE id=$1',[id])).rows[0];
  const before=await saved(x.appointment_id);
  assert.equal(before.assigned_staff_id,ids.staff);
  const take=b.getByRole('button',{name:'Take over Handoff Fixture · #'+x.ticket_number});
  await b.getByRole('row').filter({hasText:'Handoff Fixture'}).waitFor();
  assert.equal(await take.count(),0);
  await a.getByRole('button',{name:'Take Break',exact:true}).click();
  await a.getByRole('dialog').getByRole('button',{name:/Start .* min break/}).click();
  await take.waitFor();
  await take.press('Enter');
  await serve(b).waitFor();
  await serve(a).waitFor({state:'detached'});
  assert.deepEqual(await saved(x.appointment_id),{...before,assigned_staff_id:ids.other,handoff_version:'1'});
  await serve(b).click();
  await serve(b).waitFor({state:'detached'});
  const history=(await pool.query("SELECT action_type,staff_id,old_data->>'assigned_staff_id' AS prior,new_data->>'assigned_staff_id' AS holder FROM staff_actions WHERE resource_id=$1 ORDER BY created_at,id",[x.appointment_id])).rows;
  assert.deepEqual(history.map(r=>[r.action_type,r.staff_id,r.prior,r.holder]),[
    ['call_customer',ids.staff,null,ids.staff],['take_over_visit',ids.other,ids.staff,ids.other],['mark_served',ids.other,ids.other,ids.other]]);
  assert.equal((await saved(x.appointment_id)).status,'completed');
  console.log('PASS Clerk A called and went on break; Clerk B saw the offer, took over and completed the same visit with original start/check-in times and exactly three audit entries');

  await a.getByRole('button',{name:'Appointments',exact:true}).click();
  await a.getByRole('button',{name:'New Appointment',exact:true}).click();
  const restricted=a.getByRole('dialog',{name:'New Appointment'});
  await restricted.locator('#staff-book-location').click();
  assert.deepEqual(await a.getByRole('option').allTextContents(),['Synthetic Office']);
  await a.keyboard.press('Escape');
  const filtered=a.waitForResponse(r=>new URL(r.url()).pathname==='/rest/v1/customers');
  await restricted.locator('#customer-search').fill('East');
  assert.deepEqual(await (await filtered).json(),[]);
  await a.keyboard.press('Escape');

  // Leave an earlier visit waiting at the first office. The second-office call
  // must honor the clerk's selected office, even with an older ticket elsewhere.
  const waiting=await createWalk('Earlier','2025550148');
  await picker(b).selectOption(east);
  await b.getByRole('button',{name:'Appointments',exact:true}).click();
  await b.getByRole('button',{name:'New Appointment',exact:true}).click();
  const dialog=b.getByRole('dialog',{name:'New Appointment'});
  await dialog.locator('#customer-search').fill('East');
  await dialog.getByRole('button',{name:'East Visitor'}).click();
  await dialog.locator('#staff-book-location').click();
  await b.getByRole('option',{name:'East Office'}).click();
  await dialog.locator('#staff-book-service').click();
  await b.getByRole('option',{name:/East Review/}).click();
  await dialog.locator('#staff-book-date').fill('2045-04-04');
  await dialog.locator('#time').fill('10:30');
  const booked=b.waitForResponse(r=>r.url().endsWith('/rpc/staff_book_existing_customer'));
  await dialog.getByRole('button',{name:'Create Appointment',exact:true}).click();
  const response=await booked; assert.ok(response.ok()); const y=await response.json();
  await dialog.waitFor({state:'hidden'});
  const scheduled=b.getByRole('row').filter({hasText:'East Visitor'}).filter({hasText:'Scheduled'});
  const bookedNotice=b.getByRole('region',{name:'Notifications',exact:true}).filter({has:b.getByRole('button',{name:'Close'})});
  await bookedNotice.getByRole('button',{name:'Close'}).click();
  await scheduled.getByRole('button',{name:'Check In',exact:true}).press('Enter');
  await b.getByRole('row').filter({hasText:'East Visitor'}).filter({hasText:'Checked In'}).waitFor();
  await b.getByRole('button',{name:'Queue Dashboard',exact:true}).click();
  assert.equal(await picker(b).inputValue(),east);
  await call(b).click();
  await serve(b).waitFor();
  await serve(b).click();
  await serve(b).waitFor({state:'detached'});
  assert.equal((await saved(y)).status,'completed');
  assert.equal((await saved(y)).assigned_staff_id,ids.other);
  assert.equal((await saved(waiting.appointment_id)).status,'checked_in');
  assert.equal((await pool.query('SELECT location_id FROM appointments WHERE id=$1',[y])).rows[0].location_id,east);
  assert.equal(await a.getByRole('row').filter({hasText:'East Visitor'}).count(),0);
  console.log('PASS dual-office clerk booked, checked in, called and served in office two in one session; earlier office-one ticket stayed waiting, single-office clerk had one picker option and no second-office contact');
}
