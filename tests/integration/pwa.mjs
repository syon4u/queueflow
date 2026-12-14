import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';
import { chromium } from 'playwright-core';

// Act as a refusing proxy as well as a static origin. This covers worker
// traffic, which Playwright page routing does not always intercept.
const root = fileURLToPath(new URL('../../dist/', import.meta.url));
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let origin;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.origin !== origin || req.method !== 'GET') {
      res.writeHead(403).end();
      return;
    }
    const file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (file !== resolve(root) && !file.startsWith(resolve(root) + sep)) {
      res.writeHead(404).end();
      return;
    }
    const path = extname(file) ? file : resolve(root, 'index.html');
    const content = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});
server.on('connect', (_, socket) => socket.destroy());
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN,
    args: ['--proxy-server=' + origin, '--proxy-bypass-list=<-loopback>', '--disable-quic'] });
  const context = await browser.newContext();
  const tab = await context.newPage();
  await tab.goto(origin + '/pricing');
  await tab.getByRole('heading', {name:'Plans that grow with your queue'}).waitFor();
  await tab.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const cached = await tab.evaluate(async () => {
    const lists = await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(r => r.url)));
    return lists.flat();
  });
  assert.ok(cached.some(value => new URL(value).pathname.endsWith('/index.html')));
  for (const entry of cached) {
    const url = new URL(entry);
    assert.equal(url.origin, origin);
    assert.doesNotMatch(url.pathname, /^\/(?:rest|auth|functions|storage|realtime)\//);
  }
  await context.setOffline(true);
  const sample = await tab.goto(origin + '/demo/');
  assert.ok(sample?.fromServiceWorker());
  await tab.getByRole('button', {name: 'Join sample queue'}).click();
  assert.equal(await tab.getByTestId('demo-wait').innerText(), '37 min');
  assert.ok(cached.some(entry => entry.endsWith('.woff2')));
  assert.ok(await tab.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('600 16px Inter') && document.fonts.check('700 32px "Bricolage Grotesque"');
  }), 'Interface fonts are available offline');
  const offline = await tab.goto(origin + '/appointment-lookup');
  assert.ok(offline?.fromServiceWorker());
  await tab.getByRole('heading', {name:'Find My Appointment'}).waitFor();
  await tab.locator('#confirmation').fill('APT-11223344');
  await tab.getByRole('button', {name:'Find Appointment',exact:true}).click();
  await tab.getByRole('alert').filter({hasText:/./}).first().waitFor();
  await context.setOffline(false);
  await tab.setViewportSize({width:320, height:640});
  const footer = tab.getByRole('contentinfo');
  const destinations = ['/customer', '/check-in', '/status', '/appointment-lookup'];
  assert.deepEqual(await footer.locator('nav a').evaluateAll(links => links.map(a => a.pathname)), destinations);
  await tab.getByRole('button', {name:'Menu',exact:true}).press('Enter');
  const menu = tab.getByRole('dialog');
  await menu.waitFor();
  assert.deepEqual(await menu.locator('nav a').evaluateAll(links => links.map(a => a.pathname)), [...destinations, '/auth']);
  await menu.getByRole('link', {name:'Check status'}).press('Enter');
  await tab.waitForURL(origin + '/status');
  await tab.locator('h1').waitFor();
  console.log('PASS offline sample, bundled fonts, visitor links and keyboard navigation');
  await tab.goto(origin + '/pricing');
  await tab.getByRole('heading', {name:'Plans that grow with your queue'}).waitFor();
  console.log('PASS built service worker controlled an offline deep link, reported lookup failure and cached only static assets');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
