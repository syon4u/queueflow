import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { focusError } from './accessibility.mjs';

export async function checkCatalog({page, origin, pool, ids, fillBooking}) {
  const office = randomUUID(), special = randomUUID(), global = randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Second Office','Fixture Road','open',4,0,0)",[office]);
  await pool.query("INSERT INTO services(id,name,location_id,duration,max_appointments_per_slot) VALUES ($1,'Shared Review',$2,43,1),($3,'Shared Review',NULL,17,2)",
    [special, ids.site, global]);
  await pool.query("INSERT INTO customer_location_services(id,custom_location_name,is_custom_location) VALUES ($1,'Personal location',true)",[randomUUID()]);

  const tab = await page('/customer',undefined,'America/New_York');
  await tab.clock.setFixedTime(new Date('2030-04-01T02:00:00Z'));
  await tab.reload();
  await fillBooking(tab);
  const submit = tab.getByRole('button',{name:'Submit Appointment Request'});
  await tab.locator('#phone').fill('12');
  await focusError(tab,submit,tab.locator('#phone'));
  await tab.locator('#phone').fill('2025550198');
  await tab.locator('#email').fill('invalid');
  await focusError(tab,submit,tab.locator('#email'));
  await tab.locator('#email').fill('');
  assert.equal(await tab.locator('#preferredDate').getAttribute('min'),'2030-03-31');
  await tab.locator('#preferredDate').fill('2030-03-30');
  await focusError(tab,submit,tab.locator('#preferredDate'));
  await tab.locator('#preferredDate').fill('2030-04-01');

  await tab.locator('#service').click();
  await tab.getByRole('option',{name:/Shared Review/}).click();
  assert.match(await tab.locator('#service').innerText(),/43/);
  await tab.locator('#location').click();
  assert.equal(await tab.getByRole('option',{name:'Personal location'}).count(),0);
  await tab.getByRole('option',{name:'Second Office'}).click();
  assert.match(await tab.locator('#service').innerText(),/17/);
  const receipt = tab.waitForResponse(r => r.url().endsWith('/rpc/public_create_appointment_once'));
  await submit.press('Enter');
  const booked = await (await receipt).json();
  await tab.getByRole('dialog').getByText(booked.confirmation_code,{exact:true}).waitFor();
  assert.equal(booked.service_id,global);
  assert.equal(booked.location_id,office);
  await tab.context().close();

  const kiosk = await page('/');
  const locations = origin+'/rest/v1/locations?*';
  await kiosk.route(locations,route => route.fulfill({status:503,contentType:'application/json',body:'{"message":"Synthetic disconnection"}'}));
  await kiosk.goto(origin+'/kiosk');
  await kiosk.getByRole('alert').filter({hasText:/could not load its locations/}).waitFor();
  await kiosk.unroute(locations);
  await kiosk.getByRole('button',{name:'Retry',exact:true}).press('Enter');
  await kiosk.getByRole('button',{name:/Synthetic Office/}).press('Enter');
  const shared = kiosk.getByRole('button',{name:/Shared Review/});
  assert.equal(await shared.count(),1);
  assert.match(await shared.innerText(),/43/);
  await shared.press('Space');
  await kiosk.locator('#firstName').fill('Catalog');
  await kiosk.locator('#lastName').fill('Fixture');
  await kiosk.locator('#phone').fill('2025550199');
  const command = origin+'/rest/v1/rpc/public_create_appointment_once';
  let original;
  await kiosk.route(command,async route => {
    const saved = await route.fetch();
    assert.equal(saved.status(),200);
    original = await saved.json();
    await route.abort('failed');
  }, {times:1});
  const generate = kiosk.getByRole('button',{name:'Generate Ticket'});
  await generate.press('Enter');
  await kiosk.getByRole('alert').filter({hasText:/Connection interrupted/}).waitFor();
  assert.equal(await kiosk.locator('#firstName').inputValue(),'Catalog');
  const retry = kiosk.waitForResponse(r=>r.url()===command);
  await generate.press('Enter');
  const replayed = await (await retry).json();
  assert.equal(replayed.appointment_id,original.appointment_id);
  assert.equal(replayed.service_id,special);
  assert.equal(replayed.service_duration,43);
  await kiosk.getByText(original.confirmation_code,{exact:false}).first().waitFor();
  const count = await pool.query("SELECT count(*) FROM appointments JOIN customers ON customer_id=customers.id WHERE customers.phone='2025550199'");
  assert.equal(count.rows[0].count,'1');
  await kiosk.context().close();
  console.log('PASS global and office-specific bookings, local midnight validation, kiosk catalog recovery and exactly one ticket after receipt loss');
}
