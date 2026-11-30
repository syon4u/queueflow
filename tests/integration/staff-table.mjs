import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scan } from './accessibility.mjs';

export async function checkStaffTable({page,pool,ids,origin}) {
  const customer=randomUUID();
  await pool.query("INSERT INTO customers(id,first_name,last_name,phone) VALUES ($1,'Office','Fixture','2025550182')",[customer]);
  await pool.query("INSERT INTO appointments(customer_id,service_id,location_id,status,scheduled_time) VALUES ($1,$2,$3,'completed','2030-02-01')",[customer,ids.long,ids.site]);
  const staff=await page('/staff',ids.staff);
  await staff.getByRole('button',{name:'Appointments',exact:true}).click();
  const create=staff.getByRole('button',{name:'New Appointment',exact:true});
  async function fill() {
    await create.click();
    const dialog=staff.getByRole('dialog',{name:'New Appointment'});
    await dialog.locator('#customer-search').fill('Office');
    await dialog.getByRole('button',{name:'Office Fixture'}).click();
    await dialog.locator('#staff-book-service').click();
    await staff.getByRole('option',{name:/Short Visit/}).click();
    await dialog.locator('#staff-book-location').click();
    await staff.getByRole('option',{name:/Synthetic Office/}).click();
    await dialog.locator('#staff-book-date').fill('2045-03-03');
    await dialog.locator('#time').fill('10:00');
    await dialog.locator('#notes').fill('Synthetic office booking');
    return dialog;
  }
  const booked=origin+'/rest/v1/rpc/staff_book_existing_customer';
  let committed;
  await staff.route(booked,async r=>{
    const res=await r.fetch();
    assert.ok(res.ok(),'Synthetic staff booking reached database');
    committed=await res.json();
    await r.abort();
  },{times:1});
  let dialog=await fill();
  const submit=()=>dialog.getByRole('button',{name:'Create Appointment',exact:true}).press('Enter');
  await submit();
  await dialog.getByRole('alert').waitFor();
  await staff.reload();
  await staff.getByRole('button',{name:'Appointments',exact:true}).click();
  dialog=await fill();
  await submit();
  await dialog.waitFor({state:'hidden'});
  const row=staff.getByRole('row').filter({hasText:'Office Fixture'}).filter({hasText:'Short Visit'});
  // Intercept only this disposable browser's request. No Edge transport or provider is contacted.
  await staff.route('**/functions/v1/send-communication', async route => {
    assert.deepEqual(route.request().postDataJSON(), { action:'scheduled_confirmation', appointmentId:committed });
    await route.fulfill({ json:{success:true} });
  });
  await row.getByRole('button',{name:'Email confirmation'}).click();
  await row.getByRole('status').filter({hasText:'accepted for email delivery'}).waitFor();
  await row.getByRole('button',{name:'Check In',exact:true}).click();
  await row.getByRole('button',{name:'Start',exact:true}).click();
  await row.getByRole('button',{name:'Pause',exact:true}).click();
  await row.getByRole('button',{name:'Start',exact:true}).click();
  await row.getByRole('button',{name:'Complete',exact:true}).click();
  await row.getByText('Completed',{exact:true}).waitFor();
  assert.equal(await row.count(),1);
  assert.deepEqual((await pool.query('SELECT id,customer_id,status FROM appointments WHERE id=$1',[committed])).rows,[{id:committed,customer_id:customer,status:'completed'}]);
  // A second booking can still be cancelled through the table before service.
  const other=await pool.query("SELECT public_create_appointment('Other','Fixture','2025550194',p_service_id=>$1,p_location_id=>$2) AS a",[ids.long,ids.site]);
  const cancel=staff.getByRole('row').filter({hasText:'Other Fixture'});
  await cancel.getByRole('button',{name:'Cancel',exact:true}).click();
  await cancel.getByText('Cancelled',{exact:true}).waitFor();
  assert.equal((await pool.query("SELECT count(*) FROM staff_actions WHERE action_type='cancel' AND resource_id=$1",[other.rows[0].a.appointment_id])).rows[0].count,'1');
  const notice = staff.getByRole('region',{name:'Notifications',exact:true}).filter({has:staff.getByRole('button',{name:'Close'})});
  await notice.getByRole('status').filter({hasText:'Success'}).waitFor();
  await scan(staff,'staff appointments table');
  await staff.keyboard.press('F8');
  assert.ok(await notice.evaluate(el => el.contains(document.activeElement)));
  await staff.keyboard.press('Escape');
  await notice.waitFor({state:'hidden'});
  await pool.query(`INSERT INTO appointments(customer_id,location_id,service_id,status,scheduled_time,check_in_time,end_time)
    SELECT $1,$2,$3,'completed','2046-01-01'::timestamptz + n * interval '1 minute',now()-interval '2 hours',now()
    FROM generate_series(1,1030) n`,[customer,ids.site,ids.long]);
  const tail = await pool.query("SELECT public_create_appointment('Latest','Visitor','2025550141',p_service_id=>$1,p_location_id=>$2,p_scheduled_time=>'2047-01-01',p_check_in=>true) AS a",[ids.long,ids.site]);
  await staff.getByRole('navigation',{name:'Appointments'}).getByText('1–25 / 1034').waitFor();
  const nextPage = staff.getByRole('navigation',{name:'Appointments'}).getByRole('button',{name:'Next'});
  await nextPage.press('Enter');
  await staff.getByText('26–50 / 1034').waitFor();
  await staff.getByRole('button',{name:'Show Filters'}).click();
  await staff.locator('#customer-filter').fill('Latest Visitor');
  await staff.getByRole('row').filter({hasText:'Latest Visitor'}).waitFor();
  assert.equal(await staff.locator('tbody tr').count(),1);
  await staff.getByRole('button',{name:'Queue Dashboard'}).click();
  await staff.getByRole('row').filter({hasText:'Latest Visitor'}).getByText('#1',{exact:true}).waitFor();
  assert.equal(tail.rows[0].a.position,1);
  console.log('PASS authorized paging, name filter and active queue beyond 1,000 prior rows');
  console.log('PASS selected-customer booking replay after reload, one row, check-in, start, pause, resume, complete and cancel through real staff table');
}
