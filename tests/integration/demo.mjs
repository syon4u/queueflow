import assert from 'node:assert/strict';
import { scan } from './accessibility.mjs';

// Install before the link is followed. The usual harness blocks external
// traffic, but this demo must not even attempt to use the loopback APIs.
async function isolate(tab, origin) {
  const attempts = [];
  const context = tab.context();
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const staticAsset = ['script', 'stylesheet', 'image', 'font', 'manifest'].includes(request.resourceType());
    const document = request.resourceType() === 'document' && url.pathname === '/demo';
    if (url.origin === origin && request.method() === 'GET' && (staticAsset || document)
        && !/^\/(rest|auth|functions|realtime|storage)\//.test(url.pathname)) {
      return route.fallback();
    }
    attempts.push([request.method(), request.resourceType(), url.origin, url.pathname]);
    return route.abort();
  });
  await context.routeWebSocket('**/*', socket => {
    // Vite injects a loopback HMR handshake at / even with HMR disabled.
    // Close that connection too, without forwarding any frame to a server.
    if (socket.url() !== origin.replace('http:', 'ws:') + '/') {
      attempts.push(['WebSocket', new URL(socket.url()).pathname]);
    }
    return socket.close();
  });
  tab.on('pageerror', error => attempts.push(['Uncaught error', error.message]));
  return () => assert.deepEqual(attempts, [], 'Demo must work with static assets alone');
}

async function checkStorage(tab, permitted) {
  const { cookies, origins } = await tab.context().storageState({indexedDB:true});
  assert.deepEqual(cookies, []);
  const storage = origins.flatMap(entry => entry.localStorage);
  assert.deepEqual(storage.filter(key => key.name !== 'i18nextLng'), permitted);
  assert.deepEqual(origins.flatMap(entry => entry.indexedDB ?? []), []);
  assert.deepEqual(await tab.evaluate(() => Object.keys(sessionStorage)), []);
}

async function checkScreen(tab, permitted = []) {
  const demo = tab.getByTestId('queue-demo');
  await demo.waitFor();
  assert.equal(await tab.locator('input:not([type=radio]), textarea, [contenteditable=true], [role=textbox]').count(), 0,
    'Sample visits cannot ask for personal information');
  await tab.evaluate(() => document.fonts.ready);
  assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Demo must fit without scrolling horizontally');
  await checkStorage(tab, permitted);
}

async function tabTo(tab, target) {
  await target.waitFor();
  for (let n = 0; n < 12; n++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await tab.keyboard.press('Tab');
  }
  assert.fail('Keyboard cannot reach ' + target);
}

async function play(tab, mobile) {
  const demo = tab.getByTestId('queue-demo');
  const panel = name => demo.getByTestId('demo-' + name);
  const button = name => demo.getByRole('button',{name,exact:true});
  const status = demo.getByRole('status');
  const original = await status.elementHandle();
  assert.equal(await status.getAttribute('aria-atomic'), 'true');
  assert.equal((await status.getAttribute('aria-live')) ?? 'polite', 'polite');
  const pickup = demo.getByRole('radio',{name:/Document pickup/});
  const application = demo.getByRole('radio',{name:/New application/});
  await tabTo(tab,pickup);
  assert.ok(await pickup.isChecked());
  if (mobile) {
    await tab.keyboard.press('ArrowRight');
    assert.ok(await application.isChecked());
  }
  assert.match(await panel('desk').innerText(),/A-104/);
  assert.match(await panel('desk').innerText(),/37 min/);
  await tabTo(tab,button('Join sample queue'));
  const advance = async (next, key = 'Enter') => {
    const previous = await status.textContent();
    await tab.keyboard.press(key);
    await button(next).waitFor();
    assert.ok(await button(next).evaluate(el => el === document.activeElement), 'Focus stays on ' + next);
    assert.ok(await button(next).evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.top >= -1 && rect.bottom <= innerHeight + 1;
    }), 'Next control remains visible after the queue changes');
    assert.ok(await status.evaluate((el, before) => el === before, original), 'Stable live region');
    const announcement = (await status.textContent()).trim();
    assert.ok(announcement && announcement !== previous.trim(), 'Announce the new step');
    await checkScreen(tab);
    return announcement;
  };
  const position = async (number, wait) => {
    assert.equal((await panel('position').innerText()).trim(),String(number));
    assert.equal((await panel('wait').innerText()).trim(),wait + ' min');
    assert.match(await panel('visitor').innerText(),/A-105/);
    assert.match(await panel('desk').innerText(),/A-105/);
  };
  assert.match(await advance('Call next'), /A-105.*37 min/);
  for (const name of ['visitor','desk']) {
    const text = await panel(name).innerText();
    assert.match(text,mobile ? /New application/ : /Document pickup/);
    assert.match(text,mobile ? /20 min/ : /8 min/);
  }
  await position(2,37);
  await scan(tab, mobile ? 'demo waiting at 320px' : 'demo waiting');
  assert.match(await advance('Mark served','Space'),/A-104.*Desk 3/);
  await position(2,37);
  assert.match(await panel('board').innerText(),/A-104/);
  assert.match(await panel('board').innerText(),/Desk 3/i);
  assert.match(await advance('Call next'), /A-105.*0 min/);
  await position(1,0);
  assert.match(await advance('Mark served'),/A-105.*Desk 3/);
  for (const name of ['board','visitor','desk']) {
    assert.match(await panel(name).innerText(),/A-105/);
  }
  assert.match(await panel('board').innerText(),/Desk 3/i);
  await scan(tab, mobile ? 'demo called at 320px' : 'demo called');
  await advance('Try again');
  assert.match(await panel('visitor').innerText(),/Visit complete/i);
  assert.match(await panel('board').innerText(),/Queue cleared/i);
  assert.equal(await panel('desk').getByText('Served',{exact:true}).count(),2);
  await advance('Join sample queue');
  assert.doesNotMatch(await panel('desk').innerText(),/A-105/);
  await advance('Call next');
  await button('Reset demo').press('Enter');
  await button('Join sample queue').waitFor();
  assert.doesNotMatch(await panel('desk').innerText(),/A-105/);

  // Prove that a page reload also discards a live sample.
  await button('Join sample queue').click();
  await position(2,37);
  await tab.reload();
  await button('Join sample queue').waitFor();
  await checkScreen(tab);
  assert.doesNotMatch(await panel('desk').innerText(),/A-105/);
}

async function checkLanguages(tab) {
  const translations = [
    ['es','Español','Reiniciar demo','Unirse a la fila de prueba','Solo datos de ejemplo. No se reserva ni se envía nada.'],
    ['ht','Kreyòl Ayisyen','Rekòmanse demonstrasyon an','Antre nan liy egzanp lan','Se done egzanp sèlman. Pa gen okenn rezèvasyon ni mesaj k ap fèt.'],
    ['pt','Português','Reiniciar demonstração','Entrar na fila de teste','Apenas dados de exemplo. Nada é agendado ou enviado.'],
  ];

  // This synthetic expired token would normally trigger session recovery.
  // The demo must leave it untouched, even when opened directly.
  const expired = {name:'sb-127-auth-token',value:JSON.stringify({
    access_token:crypto.randomUUID(),refresh_token:crypto.randomUUID(),expires_at:1,
  })};
  await tab.evaluate(({name,value}) => localStorage.setItem(name,value), expired);
  await tab.reload();
  const demo = tab.getByTestId('queue-demo');
  const button = name => tab.getByRole('button',{name,exact:true});
  const ticket = demo.getByTestId('demo-visitor').getByText('A-105',{exact:true});
  await button('Join sample queue').press('Enter');
  let current = 'English';
  for (const [lang, label, reset, join, disclaimer] of translations) {
    await ticket.waitFor();
    await button(current).click();
    await tab.getByRole('menuitem',{name:label,exact:true}).click();
    await demo.getByText(disclaimer,{exact:true}).waitFor();
    assert.equal(await tab.locator('html').getAttribute('lang'),lang);
    assert.ok(await ticket.isVisible(), 'Changing language keeps the same sample ticket');
    assert.equal(await demo.getByTestId('demo-position').innerText(),'2');
    assert.equal(await demo.getByTestId('demo-wait').innerText(),'37 min');
    assert.doesNotMatch(await demo.innerText(),/Join sample queue|Reset demo|Call next|Sample data only|Document pickup/);
    await checkScreen(tab,[expired]);
    await button(reset).press('Enter');
    await button(join).waitFor();
    await checkScreen(tab,[expired]);
    await button(join).press('Enter');
    await ticket.waitFor();
    assert.match(await demo.getByRole('status').textContent(),/A-105.*37 min/);
    current = label;
  }
}

export async function checkDemo({page,origin,pool}) {
  const desktop = {width:1280,height:800}, phone = {width:320,height:640};
  for (const [route,index,viewport] of [['/',0,desktop], ['/',1,phone], ['/pricing',0,desktop]]) {
    const tab = await page(route, undefined, undefined, viewport);
    try {
      const links = tab.getByRole('link',{name:'Try the interactive demo',exact:true});
      await links.first().waitFor();
      assert.equal(await links.count(), route === '/' ? 2 : 1);
      assert.equal(await links.nth(index).getAttribute('href'), '/demo');
      if (route === '/') assert.ok(await tab.locator('a[href="/customer"]').count() > 0);
      assert.ok(await tab.locator('a[href="mailto:info@garrickinternational.com?subject=QueueFlow"]').count() > 0);
      const verifyIsolation = await isolate(tab,origin);
      await links.nth(index).click();
      await tab.waitForURL(origin + '/demo');
      verifyIsolation();
      await checkScreen(tab);
      const demo = tab.getByTestId('queue-demo');
      await demo.getByText('Interactive demo',{exact:true}).first().waitFor();
      await demo.getByText('Sample data only. Nothing is booked or sent.',{exact:true}).waitFor();
      if (route === '/') {
        await play(tab, viewport === phone);
      } else {
        await scan(tab, 'demo from pricing');
        await tab.setViewportSize(phone);
        await checkLanguages(tab);
      }
      verifyIsolation();
      console.log('PASS isolated demo from',route,'link',index+1,'at',viewport.width,'px');
    } finally {
      await tab.context().close();
    }
  }
  const counts = await pool.query('SELECT (SELECT count(*) FROM appointments)::int AS appointments, (SELECT count(*) FROM customers)::int AS customers');
  assert.deepEqual(counts.rows,[{appointments:0,customers:0}]);
  console.log('PASS no API, Realtime, external request or saved visit. English, Spanish, Haitian Creole and Portuguese');
}
