import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function checkPersonalTicketAndShift({mixed, staff, staffId, origin, pool, ids}) {
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2) ON CONFLICT DO NOTHING',[staffId,ids.site]);
  const shift = async () => (await pool.query('SELECT status,availability_status FROM profiles WHERE id=$1',[staffId])).rows[0];
  assert.deepEqual(await shift(), {status:'active',availability_status:'unavailable'});
  await staff.getByRole('heading',{name:'Staff Status: Unavailable'}).waitFor();
  await staff.getByRole('status').filter({hasText:/^Inactive$/}).waitFor();
  assert.equal(await staff.getByRole('button',{name:'Take Break',exact:true}).count(),0);

  // A concurrent reservation belongs to a different synthetic customer.
  const {rows:[{other}]} = await pool.query(
    "SELECT public_create_appointment_once($1,'Other','Holder','2025550118',p_service_id=>$2,p_location_id=>$3,p_scheduled_time=>now()+interval '3 days') AS other",
    [randomUUID(),ids.short,ids.site]);
  await mixed.getByRole('button',{name:'Check Queue Status',exact:true}).click();
  await mixed.waitForURL(origin+'/status');
  const paths = new Map();
  const translationReads = [];
  const track = req => {
    const url = new URL(req.url());
    const path = url.pathname;
    if (path === '/rest/v1/service_translations') translationReads.push({ method: req.method(), query: url.searchParams });
    if (path.startsWith('/rest/v1/')) paths.set(path.slice('/rest/v1/'.length),new URL(mixed.url()).pathname);
  };
  mixed.on('request',track);
  // Full-page entries also exercise session restoration with both roles.
  await mixed.reload();
  await mixed.locator('#confirmation').fill('APT-00000000');
  await mixed.getByRole('button',{name:'Find My Status'}).click();
  await mixed.getByRole('alert').filter({hasText:/not found|no appointment/i}).waitFor();
  await mixed.getByRole('link',{name:'Book New Appointment'}).click();
  const form = mixed.locator('form').filter({has:mixed.locator('#firstName')});
  await form.locator('#firstName').fill('Personal');
  await form.locator('#lastName').fill('Ticket');
  await form.locator('#phone').fill('2025550117');
  await form.getByRole('combobox').first().click();
  await mixed.getByRole('option',{name:/Long Review/}).click();
  await form.getByRole('combobox').nth(1).click();
  await mixed.getByRole('option',{name:/Synthetic Office/}).click();
  await form.locator('#preferredDate').fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
  await form.locator('#preferredTime').fill('10:00');
  const receipt = mixed.waitForResponse(r=>r.url().endsWith('/rpc/public_create_appointment_once'));
  await form.getByRole('button',{name:'Submit Appointment Request'}).click();
  const own = await (await receipt).json();
  await mixed.getByRole('dialog').getByText(own.confirmation_code,{exact:true}).waitFor();
  await mixed.goto(origin+'/check-in');
  await mixed.locator('#confirmation-code').fill(own.confirmation_code);
  const matched = mixed.waitForResponse(r=>r.url().endsWith('/rpc/public_list_appointments'));
  await mixed.getByRole('button',{name:'Find Appointment'}).click();
  assert.deepEqual((await (await matched).json()).map(a=>a.appointment_id),[own.appointment_id]);
  await mixed.getByRole('button',{name:'Check Me In'}).click();
  await mixed.getByText("You're checked in!",{exact:true}).waitFor();
  await mixed.goto(origin+'/status');
  await mixed.locator('#confirmation').fill(own.confirmation_code);
  await mixed.getByRole('button',{name:'Find My Status'}).click();
  const result = mixed.getByRole('region',{name:'Queue status results'});
  await result.getByText('#1',{exact:true}).waitFor();
  await result.getByText('Personal Ticket',{exact:true}).waitFor();

  // Reload to make the snapshot independent of socket availability.
  await staff.reload();
  await staff.getByRole('row').filter({hasText:'Personal Ticket'}).waitFor();
  const call = staff.getByRole('button',{name:'Call Next Customer'});
  assert.ok(await call.isDisabled());
  await staff.getByRole('button',{name:'Appointments',exact:true}).click();
  const start = staff.getByRole('row').filter({hasText:'Personal Ticket'}).getByRole('button',{name:'Start',exact:true});
  await start.waitFor();
  assert.ok(await start.isDisabled());
  await staff.getByRole('button',{name:'Set Active',exact:true}).click();
  await staff.getByRole('heading',{name:'Staff Status: Available'}).waitFor();
  assert.ok(await start.isEnabled());
  await staff.reload();
  await staff.getByRole('status').filter({hasText:/^Active$/}).waitFor();
  assert.ok(await call.isEnabled());
  const availabilityRead = url => url.pathname === '/rest/v1/profiles' && url.searchParams.get('select')?.includes('availability_status');
  await staff.route(availabilityRead, route=>route.fulfill({status:503,json:{message:'Synthetic interruption'}}));
  await staff.reload();
  const failed = staff.getByRole('alert').filter({hasText:'Failed to fetch staff status'});
  await failed.waitFor();
  assert.ok(await call.isDisabled());
  await staff.unroute(availabilityRead);
  await failed.getByRole('button').click();
  await staff.getByRole('heading',{name:'Staff Status: Available'}).waitFor();
  assert.ok(await call.isEnabled());
  await staff.getByRole('button',{name:'Take Break',exact:true}).click();
  await staff.getByRole('dialog').getByRole('button',{name:/Start .* min break/}).click();
  await staff.getByRole('heading',{name:'Staff Status: On Break'}).waitFor();
  assert.ok(await call.isDisabled());
  await staff.getByRole('button',{name:'Available',exact:true}).click();
  await staff.getByRole('status').filter({hasText:/^Active$/}).waitFor();
  assert.ok(await call.isEnabled());
  assert.deepEqual(await shift(), {status:'active',availability_status:'available'});

  await mixed.goto(origin+'/appointment-lookup');
  await mixed.locator('#confirmation').fill(own.confirmation_code);
  await mixed.getByRole('button',{name:'Find Appointment'}).click();
  mixed.once('dialog',dialog=>dialog.accept());
  await mixed.getByRole('button',{name:'Cancel Appointment'}).click();
  await mixed.getByText('Cancelled',{exact:true}).first().waitFor();
  mixed.off('request',track);
  const allowed = new Set(['locations','services','service_translations','customer_location_services','rpc/current_account_roles',
    'rpc/public_find_appointment','rpc/public_list_appointments','rpc/public_check_in','rpc/public_create_appointment_once',
    'rpc/scheduled_arrival_receipt','rpc/public_cancel_appointment','rpc/queue_revision_token']);
  assert.deepEqual([...paths].filter(([path])=>!allowed.has(path)),[]);
  const visibleServices = new Set((await pool.query('SELECT id FROM services')).rows.map(row => row.id));
  assert.ok(translationReads.length > 0, 'Personal ticket pages must resolve the public service copy');
  for (const {method,query} of translationReads) {
    assert.equal(method, 'GET');
    assert.deepEqual([...query.keys()].sort(), ['language','select','service_id']);
    assert.equal(query.get('select'), 'service_id,location_id,name,description');
    assert.equal(query.get('language'), 'eq.en');
    const filter = /^in\.\(([a-f0-9,-]+)\)$/.exec(query.get('service_id'));
    assert.ok(filter, 'Catalog copy must be filtered by service ID');
    for (const id of filter[1].split(',')) assert.ok(visibleServices.has(id), 'Expected a synthetic catalog service ID');
  }
  assert.equal((await pool.query('SELECT status FROM appointments WHERE id=$1',[other.appointment_id])).rows[0].status,'scheduled');
  assert.equal((await pool.query('SELECT status FROM appointments WHERE id=$1',[own.appointment_id])).rows[0].status,'cancelled');
  console.log('PASS customer+staff used receipt-only booking, check-in, rank and cancellation; unrelated reservation intact, zero employee reads on customer pages');
  console.log('PASS new clerk off shift; explicit start, reload, break and return synchronized labels and assignment controls');
}
