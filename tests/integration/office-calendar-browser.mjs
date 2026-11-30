import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scan, issues } from './accessibility.mjs';

export async function checkOfficeCalendar({ page, origin, pool, ids }) {
  const company = randomUUID(), otherCompany = randomUUID(), admin = randomUUID(), otherAdmin = randomUUID();
  const otherOffice = randomUUID();
  await pool.query("INSERT INTO profiles(id) VALUES ($1),($2)", [admin, otherAdmin]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'admin'),($2,'admin')", [admin, otherAdmin]);
  await pool.query("INSERT INTO locations(id,name) VALUES ($1,'Other office')", [otherOffice]);
  await pool.query("INSERT INTO calendar_private.companies VALUES ($1,'Fixture A'),($2,'Fixture B')", [company, otherCompany]);
  await pool.query('INSERT INTO calendar_private.administrators VALUES ($1,$2),($3,$4)', [company, admin, otherCompany, otherAdmin]);
  await pool.query('INSERT INTO calendar_private.offices(location_id,company_id) VALUES ($1,$2),($3,$4)', [ids.site, company, otherOffice, otherCompany]);
  const { rows: [{ id: existing }] } = await pool.query(`SELECT public_create_appointment_once($1,'Fixture','Existing','2025550130',
    p_service_id=>$2,p_location_id=>$3,p_scheduled_time=>'2099-07-07T14:00:00Z')->>'appointment_id' AS id`, [randomUUID(), ids.long, ids.site]);
  const revision = async () => (await pool.query('SELECT revision FROM calendar_private.offices WHERE location_id=$1', [ids.site])).rows[0].revision;
  const openSettings = async tab => {
    await tab.getByRole('navigation', { name:'Admin sections' }).getByRole('button', { name:'Settings', exact:true }).click();
    return tab.getByRole('group', { name:'Office hours', exact:true });
  };

  const tab = await page('/admin', admin, 'UTC', {width:390,height:844});
  const settings = await openSettings(tab);
  await settings.getByLabel('Company and office').selectOption(ids.site);
  assert.equal(await settings.getByRole('option', { name:/Fixture B/ }).count(), 0);
  const day = settings.getByRole('group', { name:'Monday', exact:true });
  async function setDraft() {
    await settings.getByLabel('Office time zone').fill('America/New_York');
    await settings.getByLabel('Scheduled visits must').selectOption('finish');
    await day.getByRole('checkbox', { name:'Open', exact:true }).check();
    await day.getByLabel('Opens at').fill('09:00');
    await day.getByLabel('Closes at').fill('17:00');
    await day.getByLabel('Walk-ins stop at').fill('15:00');
    await settings.getByLabel('Exception date').fill('2099-12-24');
    await settings.getByRole('button', {name:'Add date'}).click();
  }
  await setDraft();
  const preview = settings.getByRole('button', {name:'Preview changes'});
  const confirm = settings.getByRole('button', {name:'Confirm and save'});
  await preview.click();
  await settings.getByText(new RegExp(existing.slice(-8), 'i')).waitFor();
  await scan(tab, 'Admin office calendar preview');
  assert.deepEqual(issues, []);
  assert.equal(await revision(), 0);
  const rpc = origin + '/rest/v1/rpc/admin_office_calendar';
  await tab.route(rpc, r => r.fulfill({status:503,json:{message:'Synthetic interruption'}}), {times:1});
  await confirm.click();
  await settings.getByRole('alert').filter({hasText:'Could not confirm the change'}).waitFor();
  assert.equal(await revision(), 0);
  await settings.getByRole('button', {name:'Reload saved calendar'}).click();
  await tab.waitForFunction(() => document.querySelector('input[list="calendar-zones"]')?.value === '');
  // The failed change disappeared on reload. Set the same rule and confirm a fresh preview.
  await setDraft();
  await preview.click();
  await confirm.click();
  await settings.getByRole('status').filter({hasText:/Saved calendar.*revision 1/}).waitFor();
  await tab.reload();
  await openSettings(tab);
  await settings.getByLabel('Company and office').selectOption(ids.site);
  assert.equal(await settings.getByLabel('Office time zone').inputValue(), 'America/New_York');
  assert.equal(await day.getByLabel('Opens at').inputValue(), '09:00');
  assert.equal(await day.getByLabel('Walk-ins stop at').inputValue(), '15:00');
  assert.equal(await settings.getByRole('group', {name:'2099-12-24'}).getByRole('checkbox').isChecked(), false);
  const outside = await page('/admin', otherAdmin, 'UTC');
  const otherSettings = await openSettings(outside);
  await otherSettings.getByLabel('Company and office').selectOption(otherOffice);
  assert.equal(await otherSettings.getByRole('option', { name:/Fixture A/ }).count(), 0);

  const booking = await page('/customer', undefined, 'America/Los_Angeles');
  const form = booking.locator('form').filter({ has:booking.locator('#firstName') });
  await form.locator('#firstName').fill('Calendar');
  await form.locator('#lastName').fill('Sample');
  await form.locator('#phone').fill('2025550151');
  await form.getByRole('combobox').first().click();
  await booking.getByRole('option', { name:/Long Review/ }).click();
  await form.getByRole('combobox').nth(1).click();
  await booking.getByRole('option', { name:/Synthetic Office/ }).click();
  await form.locator('#preferredDate').fill('2030-03-10');
  await form.locator('#preferredTime').fill('02:30');
  await form.getByRole('button', {name:'Submit Appointment Request'}).click();
  await form.getByRole('alert').filter({hasText:/exists in your time zone/}).waitFor();
  await form.locator('#preferredDate').fill('2099-07-06');
  await form.locator('#preferredTime').fill('05:30');
  const submit = form.getByRole('button', {name:'Submit Appointment Request'});
  await submit.click();
  await form.getByRole('alert').filter({hasText:/outside the office/}).waitFor();
  await form.locator('#preferredTime').fill('07:00');
  await submit.click();
  await booking.getByRole('dialog').getByText(/APT-[0-9A-F]{8}/).first().waitFor();
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM appointments WHERE location_id=$1', [ids.site])).rows[0].n, 2);
  assert.equal((await pool.query('SELECT status FROM appointments WHERE id=$1',[existing])).rows[0].status, 'scheduled');
  console.log('PASS /admin scoped calendar, failed save recovery, preview, confirmed persistence and /customer booking enforcement across time zones');
}
