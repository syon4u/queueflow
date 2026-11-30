import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
export const issues = [];
export async function scan(tab, surface) {
  if (!await tab.evaluate(() => !!window.axe)) await tab.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  // Read the fully open surface, after Radix enter/focus transitions have completed.
  await tab.evaluate(async () => {
    const transitions = document.getAnimations().filter(a => Number.isFinite(a.effect?.getTiming().iterations));
    await Promise.allSettled(transitions.map(a => a.finished));
  });
  const findings = await tab.evaluate(async () => {
    const result = await window.axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return result.violations.map(v => ({rule:v.id, controls:v.nodes.map(node => node.target.join(' ') + ' ' + node.html.slice(0,100) + ' ' + node.failureSummary)}));
  });
  if (findings.length) { issues.push({surface,findings}); console.log('Accessibility findings',surface,JSON.stringify(findings)); }
  else console.log('PASS automated WCAG A/AA scan',surface);
}

export async function focusError(tab, submit, field) {
  await submit.press('Enter');
  await field.evaluate(element => {
    if (element !== document.activeElement || element.getAttribute('aria-invalid') !== 'true') throw Error('Invalid field must have focus');
    const id = element.getAttribute('aria-describedby');
    if (!id || !document.getElementById(id)?.textContent.trim()) throw Error('Invalid field needs a linked explanation');
  });
}

export async function checkTicket(kiosk, code, changeQueue) {
  const print = kiosk.getByRole('button', {name:/Print/});
  const more = kiosk.getByRole('button', {name:'More time'});
  await more.press('Enter');
  await kiosk.getByRole('status').filter({hasText:'You have 30 more seconds.'}).waitFor();
  const notice = await kiosk.getByRole('heading',{name:'Ticket Generated Successfully!'}).getAttribute('aria-describedby');
  assert.match(await kiosk.locator('#'+notice).innerText(),/30 seconds/);
  await scan(kiosk,'kiosk ticket');
  const lookupPath = new URL('/rest/v1/rpc/public_find_appointment', kiosk.url()).href;
  await kiosk.route(lookupPath, route => route.fulfill({ status:503, contentType:'application/json',
    body:JSON.stringify({message:'Synthetic disconnection'}) }), { times:1 });
  await changeQueue(); // Trigger a real committed revision while the receipt lookup is unavailable.
  const recovery = kiosk.getByRole('alert').filter({hasText:/Ticket saved/});
  await recovery.waitFor({timeout:19000});
  assert.ok(await kiosk.getByText(code,{exact:false}).first().isVisible());
  await kiosk.getByRole('button',{name:'Retry',exact:true}).press('Enter');
  await recovery.waitFor({state:'hidden'});
  await kiosk.getByRole('status').filter({hasText:'#1'}).waitFor();
  console.log('PASS saved confirmation remained available during failed kiosk refresh and keyboard retry');
  await kiosk.evaluate(() => { window.print = () => { throw Error('Synthetic print failure'); }; });
  await print.press('Enter');
  await kiosk.getByRole('alert').filter({hasText:/Could not open printing/}).waitFor();
  await kiosk.getByText(code,{exact:false}).first().waitFor();
  await kiosk.evaluate(() => { window.print = () => { document.body.dataset.printRequested = 'yes'; }; });
  await print.press('Enter');
  assert.equal(await kiosk.locator('body').getAttribute('data-print-requested'),'yes');
  await kiosk.emulateMedia({media:'print'});
  assert.equal(await more.isVisible(),false);
  assert.ok(await kiosk.getByText(code,{exact:false}).first().isVisible());
  const pdf = await kiosk.pdf();
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  await kiosk.emulateMedia({media:'screen'});
  await delay(12000);
  const renewed = Date.now();
  await more.press('Enter');
  await delay(20000);
  assert.ok(await more.isVisible(),'ticket must survive the original deadline after an extension');
  await kiosk.getByRole('button', {name:/Synthetic Office/}).waitFor({timeout:16000});
  const elapsed = Date.now() - renewed;
  assert.ok(elapsed >= 29000 && elapsed < 36000, 'kiosk reset outside the 30-second interval');
  assert.equal(await kiosk.getByText(code,{exact:false}).count(),0);
  assert.equal(await kiosk.getByText('2025550102',{exact:true}).count(),0);
  assert.ok(await kiosk.evaluate(() => document.activeElement?.matches('h2,h3')));
  console.log('PASS keyboard print failure and retry, PDF rendering, ticket extension and private reset',elapsed+'ms');
}

// Keep references from before the receipt lookup. A replacement live region with
// identical attributes or text must fail the same-node assertions.
export async function trackCustomerStatus(tab) {
  return tab.evaluateHandle(() => {
    const notice = document.querySelector('[data-queue-connection]');
    const ticket = document.querySelector('p[role="status"][aria-live="polite"].sr-only');
    const field = document.querySelector('#confirmation');
    for (const region of [notice, ticket]) {
      if (!region || region.getAttribute('role') !== 'status' || region.getAttribute('aria-live') !== 'polite' ||
          region.getAttribute('aria-atomic') !== 'true' || region.textContent !== '') {
        throw Error('Expected an empty, polite, atomic status region before lookup');
      }
    }
    if (field !== document.activeElement) throw Error('Expected keyboard focus in confirmation field');
    const state = { notice, ticket, field, noticeWrites: [], ticketWrites: [], focusMoved: false };
    for (const [node, writes] of [[notice, state.noticeWrites], [ticket, state.ticketWrites]]) {
      new MutationObserver(() => writes.push(node.textContent))
        .observe(node, { childList: true, characterData: true, subtree: true });
    }
    document.addEventListener('focusin', event => {
      if (event.target !== field) state.focusMoved = true;
    });
    return state;
  });
}

export async function checkCustomerPosition(tab, tracker, position, minutes) {
  const message = 'In Queue. Position ' + position + '. Estimated wait ' + minutes + ' minutes.';
  await tab.getByRole('status').filter({ hasText: message }).waitFor();
  assert.equal(await tracker.evaluate(state => state.ticket.textContent), message);
  assert.ok(await tracker.evaluate(state => state.ticket.isConnected && state.notice.isConnected &&
    state.field === document.activeElement && !state.focusMoved));
}

export async function checkConnectionAnnouncements(tab, tracker, sockets, connected) {
  const { queuePolling, queueStale } = JSON.parse(await readFile(new URL('../../src/i18n/locales/en/common.json', import.meta.url)));
  const notice = tab.locator('[data-queue-connection]');
  const probe = '**/rpc/queue_revision_token';
  let failProbe = false;
  await tab.route(probe, route => failProbe
    ? route.fulfill({status:503, json:{message:'Synthetic revision outage'}})
    : route.continue());
  if (connected) {
    assert.equal(await notice.getAttribute('data-queue-connection'), 'live');
    sockets.interrupt(tab.context());
  }
  await notice.getByText(queuePolling, {exact:true}).waitFor();
  assert.equal(await tracker.evaluate(state => state.notice.textContent), queuePolling);
  assert.ok((await notice.ariaSnapshot()).includes(queuePolling));
  const writes = await tracker.evaluate(state => ({ notice: state.noticeWrites.slice(), ticket: state.ticketWrites.slice() }));
  assert.deepEqual(writes.notice, [queuePolling], 'first warning entered the original empty region once');

  // Two completed fallback polls of the same revision precede a distinct failure.
  // Recording every subtree mutation also catches a rewrite with identical text.
  const revision = async () => {
    const response = await tab.waitForResponse(r => r.url().endsWith('/rpc/queue_revision_token'));
    assert.ok(response.ok());
    return response.json();
  };
  const baseline = await revision();
  assert.equal(typeof baseline, 'string');
  assert.equal(await revision(), baseline);
  failProbe = true;
  await notice.getByText(queueStale, {exact:true}).waitFor();
  assert.ok((await notice.ariaSnapshot()).includes(queueStale));
  failProbe = false;
  await notice.getByText(queuePolling, {exact:true}).waitFor();
  await tab.unroute(probe);
  const expected = [queuePolling, queueStale, queuePolling];
  if (connected) {
    sockets.resume(tab.context());
    await tab.locator('[data-queue-connection="live"]').waitFor({state:'attached'});
    expected.push('');
  }
  assert.deepEqual(await tracker.evaluate(state => state.noticeWrites), expected);
  assert.deepEqual(await tracker.evaluate(state => state.ticketWrites), writes.ticket);
  await checkCustomerPosition(tab, tracker, 1, 0);
  console.log('PASS persistent polite atomic status regions, position 2/37 to 1/0, polling and stale, equal polls without text churn, retained keyboard focus');
}

export async function checkLocalizedStatus(page, origin, code) {
  for (const lang of ['es','ht','pt']) {
    const catalog = JSON.parse(await readFile(new URL('../../src/i18n/locales/'+lang+'.json',import.meta.url),'utf8')).public;
    const tab = await page('/status');
    await tab.evaluate(locale => localStorage.setItem('i18nextLng', locale), lang);
    await tab.reload();
    await tab.getByRole('heading',{name:catalog.status.pageTitle,exact:true}).waitFor();
    assert.equal(await tab.locator('html').getAttribute('lang'),lang);
    await tab.locator('#confirmation').fill(code);
    await tab.locator('#confirmation').press('Enter');
    const phrase = catalog.status.queueAnnouncement.replace('{{position}}','1').replace('{{minutes}}','0');
    const announcement = tab.getByRole('status').filter({hasText:phrase});
    await announcement.waitFor();
    assert.ok((await announcement.ariaSnapshot()).includes(phrase));
    await tab.goto(origin+'/kiosk');
    await tab.getByRole('button',{name:/Synthetic Office/}).press('Enter');
    await tab.getByRole('button',{name:/Short Visit/}).press('Space');
    await focusError(tab,tab.getByRole('button',{name:catalog.kiosk.customer.generateTicket}),tab.locator('#firstName'));
    await tab.getByText(catalog.kiosk.customer.validation.firstNameRequired,{exact:true}).waitFor();
    await tab.goto(origin+'/customer');
    await focusError(tab,tab.getByRole('button',{name:catalog.booking.submit}),tab.locator('#firstName'));
    assert.equal(await tab.locator('#booking-error').innerText(),catalog.booking.validation.firstNameRequired);
    await tab.context().close();
    console.log('PASS localized booking and kiosk validation, remote status announcement',lang);
  }
}
