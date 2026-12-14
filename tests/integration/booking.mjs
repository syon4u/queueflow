import assert from 'node:assert/strict';
import { focusError, scan } from './accessibility.mjs';

export async function checkBookingReview({page, origin, pool, ids}) {
  // Keep both synthetic services inactive through every startup read. An
  // interceptor used only once can disappear before a second catalog fetch.
  const setActive = async active => {
    const result = await pool.query(
      'UPDATE public.services SET is_active=$1 WHERE location_id=$2 AND id IN ($3,$4)',
      [active, ids.site, ids.long, ids.short],
    );
    assert.equal(result.rowCount, 2);
  };
  await setActive(false);
  const tab = await page('/customer', undefined, 'America/New_York', {width: 360, height: 780});
  const noOverflow = async () => assert.ok(await tab.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
    [...document.querySelectorAll('form, [role="dialog"]')].every(el => el.scrollWidth <= el.clientWidth + 1)
  ), 'Booking UI must fit the viewport');
  await tab.getByRole('alert').filter({hasText: /No services/}).waitFor();
  await setActive(true);
  const marker = await tab.evaluateHandle(() => document);
  await tab.getByRole('button', {name: 'Retry', exact:true}).press('Enter');
  const form = tab.locator('form').filter({has: tab.locator('#firstName')});
  await form.waitFor();
  assert.equal(await marker.evaluate(original => original === document), true, 'Retry must preserve the page');
  assert.doesNotMatch(await form.innerText(), /1 business day/);
  const submit = form.getByRole('button', {name: 'Submit Appointment Request'});
  await focusError(tab, submit, tab.locator('#firstName'));
  await tab.locator('#firstName').fill('Fixture');
  await tab.locator('#lastName').fill('Example');
  await tab.locator('#phone').fill('2025550179');
  await tab.locator('#email').fill('invalid');
  await focusError(tab, submit, tab.locator('#email'));
  await tab.locator('#email').fill('');
  await focusError(tab, submit, tab.locator('#service'));
  const choose = async name => {
    await tab.locator('#service').press('Enter');
    await tab.getByRole('option', {name}).click();
  };
  await choose(/Short Visit/);
  await tab.locator('#location').press('Enter');
  await tab.getByRole('option', {name: /Synthetic Office/}).click();
  const review = form.getByRole('region', {name: 'Your visit'});
  await review.getByText('8 min', {exact: true}).waitFor();
  await choose(/Long Review/);
  await review.getByText('37 min', {exact: true}).waitFor();
  assert.doesNotMatch(await review.innerText(), /8 min|Fixture|Example|2025550179/);
  await tab.locator('#preferredDate').fill('2030-03-10');
  await tab.locator('#preferredTime').fill('02:30');
  await focusError(tab, submit, tab.locator('#preferredTime'));
  assert.equal(await review.locator('time').count(), 0);
  await tab.locator('#preferredDate').fill('2099-08-04');
  await tab.locator('#preferredTime').fill('10:00');
  const instant = '2099-08-04T14:00:00.000Z';
  assert.equal(await review.locator('time').getAttribute('datetime'), instant);
  for (const label of ['Long Review', 'Synthetic Office', 'Test Lane', 'America/New_York']) {
    assert.ok((await review.innerText()).includes(label), label);
  }
  await noOverflow();
  await scan(tab, 'mobile booking review');
  await tab.setViewportSize({width: 1280, height: 900});
  await noOverflow();
  await tab.setViewportSize({width: 360, height: 780});

  // The backend commits before the browser sees a network error.
  let booked;
  await tab.route(origin + '/rest/v1/rpc/public_create_appointment_once', async route => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    booked = await response.json();
    await route.abort('failed');
  }, {times: 1});
  await submit.press('Enter');
  await review.getByRole('alert').filter({hasText: /couldn’t confirm your booking/}).waitFor();
  await review.getByText(/Try again with the same details/i).waitFor();
  assert.equal(await tab.locator('#phone').inputValue(), '2025550179');
  assert.equal(await review.locator('time').getAttribute('datetime'), instant);
  await submit.press('Enter');
  const dialog = tab.getByRole('dialog');
  await dialog.getByText(booked.confirmation_code, {exact:true}).waitFor();
  assert.equal(booked.service_id, ids.long);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM appointments')).rows[0].n, 1);
  assert.equal(await dialog.locator('time').getAttribute('datetime'), instant);
  for (const label of ['Long Review', '37 min', 'Synthetic Office', 'Test Lane', 'America/New_York']) {
    assert.ok((await dialog.innerText()).includes(label), label);
  }
  assert.doesNotMatch(await dialog.innerText(), /Fixture|Example|2025550179/);
  await dialog.getByRole('img', {name: /QR for this scheduled appointment/}).waitFor();
  await noOverflow();
  await scan(tab, 'mobile booking receipt');

  // Keep clipboard contents synthetic and isolated from the runner.
  const copy = dialog.getByRole('button', {name:'Copy code'});
  await tab.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: {writeText: async () => { throw new Error('Denied'); }},
  }));
  await copy.press('Enter');
  await dialog.getByRole('status').filter({hasText: /write it down/}).waitFor();
  assert.ok(await copy.evaluate(el => el === document.activeElement));
  await tab.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: {writeText: async value => { window.syntheticClipboard = value; }},
  }));
  await copy.press('Enter');
  await dialog.getByRole('status').filter({hasText: /Code copied/}).waitFor();
  assert.equal(await tab.evaluate(() => window.syntheticClipboard), booked.confirmation_code);
  assert.equal(await tab.evaluate(code => [location.href, JSON.stringify(sessionStorage), JSON.stringify(localStorage)]
    .some(value => value.includes(code)), booked.confirmation_code), false);
  await tab.context().close();
  console.log('PASS booking catalog recovery, mobile review and receipt, keyboard validation, local time, dropped response replay, copy success and denial');
}
