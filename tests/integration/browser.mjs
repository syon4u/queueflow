import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright-core';
import { createServer } from 'vite';
import { startNativeServices } from './native-services.mjs';
import { checkPersonalTicketAndShift } from './personal-ticket.mjs';
import { checkNativeJourney } from './native-journey.mjs';
import { startAuth, checkAuth } from './local-auth.mjs';
import { verifyOutage } from './resilience.mjs';
import { checkQueueLoad } from './load.mjs';
import { checkKioskArrival } from './arrival-browser.mjs';
import { checkStaffOffices } from './staff-offices.mjs';
import { checkStaffTable } from './staff-table.mjs';
import { checkServiceTranslations } from './service-translations.mjs';
import { checkOfficeCalendar } from './office-calendar-browser.mjs';
import { checkEmployees } from './employees.mjs';
import { checkCatalog } from './catalog.mjs';
import { seedReport, checkReport, checkReportDuration } from './reports.mjs';
import { checkAccounts } from './accounts.mjs';
import { scan, issues, focusError, checkTicket, trackCustomerStatus, checkCustomerPosition, checkConnectionAnnouncements, checkLocalizedStatus } from './accessibility.mjs';
import { queueSockets } from './realtime.mjs';
import { withCluster, freePort } from './cluster.mjs';

// Tailwind resolves its project config from the process working directory.
process.chdir(fileURLToPath(new URL('../../', import.meta.url)));

await withCluster(async ({ pool, ids, apiUri }) => {
  const secret = randomBytes(48).toString('hex');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  function token(claims) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ ...claims, exp });
    return payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
  }

  const apiPort = await freePort(), uiPort = await freePort();
  const api = 'http://127.0.0.1:' + apiPort, origin = 'http://127.0.0.1:' + uiPort;
  const rest = spawn(process.env.POSTGREST_BIN || 'postgrest', [], {
    env: { ...process.env, PGRST_DB_URI: apiUri, PGRST_DB_ANON_ROLE: 'anon', PGRST_DB_SCHEMAS: 'public',
      PGRST_JWT_SECRET: secret, PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(apiPort) },
    stdio: 'ignore',
  });
  const connected = !process.argv.includes('--polling');
  const native = process.argv.includes('--native');
  const sockets = native ? null : await queueSockets(pool, origin, connected);
  console.log(native ? 'Native loopback Realtime and Auth' : connected ? 'Local connected protocol fixture' : 'Polling fallback with sockets blocked');
  let server, browser, auth, services, startupError;
  rest.on('error', error => { startupError = error; });
  try {
    for (let i = 0; i < 60; i++) {
      if (startupError) throw startupError;
      if (rest.exitCode !== null) throw Error('Local PostgREST exited during startup');
      if (await fetch(api + '/locations').then(r => r.ok, () => false)) break;
      await delay(200);
    }
    assert.ok((await fetch(api + '/locations')).ok);
    if (native) services = await startNativeServices({pool, secret});
    if (native || process.argv.includes('--auth')) auth = await startAuth({pool, apiUri, origin, secret, smtpPort:services?.smtp});
    server = await createServer({
      root: fileURLToPath(new URL('../../', import.meta.url)), mode: 'test', logLevel: 'error',
      define: { 'import.meta.env.VITE_QUEUEFLOW_TARGET': JSON.stringify('local'), 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(origin),
        'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(token({ role: 'anon' })) },
      server: { host: '127.0.0.1', port: uiPort, strictPort: true, hmr: false,
        proxy: { ...(native && {'/realtime/v1': {target:services.url, ws:true, headers:{host:'realtime-dev.localhost'},
          rewrite:p => p.replace(/^\/realtime\/v1/, '/socket')}}), ...(auth && {'/auth/v1': {target:auth.url, rewrite:p => p.replace(/^\/auth\/v1/, '')}}), '/rest/v1': { target: api, rewrite: p => p.replace(/^\/rest\/v1/, '') } } },
    });
    await server.listen();
    const engine = process.argv.includes('--firefox') ? firefox : chromium;
    browser = await engine.launch({ executablePath: engine === chromium ? process.env.CHROMIUM_BIN : process.env.FIREFOX_BIN, headless:true });
    console.log('Browser', engine.name(), browser.version());
    async function page(route, actor, timezoneId, viewport, fixedTime) {
      const context = await browser.newContext({ serviceWorkers: 'block', timezoneId, viewport });
      if (native) {
        assert.equal(actor, undefined, 'Native sessions must come from Auth');
        await context.routeWebSocket('**/*', route => {
          const url = new URL(route.url());
          if (url.protocol === 'ws:' && url.host === new URL(origin).host && url.pathname === '/realtime/v1/websocket') route.connectToServer();
          else route.close();
        });
      } else await sockets.attach(context);
      await context.route('**/*', r => {
        const url = new URL(r.request().url());
        return url.origin === origin && !url.pathname.startsWith('/functions/v1/') ? r.continue() : r.abort();
      });
      // Seed a local session only for explicit employee fixtures.
      if (actor) {
        await context.addInitScript(({ session, origin }) => {
          if (location.origin === origin) localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
        }, { origin, session: {
          access_token: token({ role: 'authenticated', sub: actor }), refresh_token: randomUUID(),
          expires_at: exp, expires_in: 3600, token_type: 'bearer',
          user: { id: actor, role: 'authenticated', aud: 'authenticated', email: 'clerk@example.invalid',
            app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
        } });
      }
      if (fixedTime) await context.clock.setFixedTime(fixedTime);
      const tab = await context.newPage();
      tab.setDefaultTimeout(45000);
      await tab.goto(origin + route);
      return tab;
    }
    if (process.argv.includes('--demo')) {
      const { checkDemo } = await import('./demo.mjs');
      await checkDemo({page,origin,pool});
      assert.deepEqual(issues, [], 'Demo accessibility checks');
      return;
    }
    if (process.argv.includes('--booking-review')) {
      const { checkBookingReview } = await import('./booking.mjs');
      await checkBookingReview({page, origin, pool, ids});
      assert.deepEqual(issues, [], 'Booking review accessibility checks');
      return;
    }
    if (process.argv.includes('--staff-filters')) {
      const { checkStaffFilters } = await import('./staff-filters.mjs');
      await checkStaffFilters({page, pool, ids});
      assert.deepEqual(issues, [], 'Staff queue filter accessibility checks');
      return;
    }
    if (process.argv.includes('--service-translations')) { await checkServiceTranslations({page,origin,pool,ids}); return; }
    if (process.argv.includes('--report-duration')) { await checkReportDuration({page,pool,ids}); return; }
    if (process.argv.includes('--calendars')) { await checkOfficeCalendar({page,origin,pool,ids}); return; }
    if (native) { await checkNativeJourney({page, origin, pool, ids, inbox:services.inboxUrl}); return; }
    if (process.argv.includes('--arrivals')) { await checkKioskArrival({page,pool,ids,origin}); return; }
    if (process.argv.includes('--personal-shift')) {
      const mixedId = randomUUID(), staffId = randomUUID();
      await pool.query("INSERT INTO profiles(id,status) VALUES ($1,'active'), ($2,'active')",[mixedId,staffId]);
      await pool.query("INSERT INTO user_roles VALUES ($1,'customer'), ($1,'staff'), ($2,'staff')",[mixedId,staffId]);
      const mixed = await page('/staff',mixedId), staff = await page('/staff',staffId);
      await checkPersonalTicketAndShift({mixed,staff,staffId,origin,pool,ids});
      return;
    }
    if (process.argv.includes('--outage')) {
      await verifyOutage({ page, pool, ids, sockets, origin }); return;
    }
    if (process.argv.includes('--load')) {
      await checkQueueLoad({pool,ids,page,api,token,connected}); return;
    }
    if (auth) { await checkAuth({page,origin,pool,token}); return; }
    if (process.argv.includes('--staff-offices')) { await checkStaffOffices({page,pool,ids}); return; }
    if (process.argv.includes('--staff-table')) {
      await checkStaffTable({page,pool,ids,origin});
      assert.deepEqual(issues, [], 'Staff table accessibility checks');
      return;
    }
    if (process.argv.includes('--employees')) {
      await checkEmployees({page, origin, pool, ids});
      assert.deepEqual(issues, [], 'Employee accessibility checks');
      return;
    }
    const [staff, sign, booking] = await Promise.all([page('/staff', ids.staff), page('/digital-signage?location=' + ids.site), page('/customer')]);
    await staff.getByRole('button', { name: 'Call Next Customer' }).waitFor();
    // Ordinary staff can change shift availability without editing an account profile.
    const clerkBreak = staff.getByRole('button', {name:'Take Break',exact:true});
    await clerkBreak.click();
    await staff.getByRole('dialog').getByRole('button', {name:/Start .* min break/}).click();
    await staff.getByRole('dialog').waitFor({state:'hidden'});
    const shiftState = async () => (await pool.query('SELECT availability_status,status FROM profiles WHERE id=$1',[ids.staff])).rows[0];
    assert.deepEqual(await shiftState(),{availability_status:'on_break',status:null});
    await staff.reload();
    await staff.getByRole('button',{name:'Set Active',exact:true}).click();
    await clerkBreak.waitFor();
    assert.deepEqual(await shiftState(),{availability_status:'available',status:null});
    console.log('PASS ordinary staff break and return across reload, account status untouched');
    const form = booking.locator('form').filter({ has: booking.locator('#firstName') });
    async function fillBooking(tab = booking) {
      const form = tab.locator('form').filter({ has: tab.locator('#firstName') });
      await form.locator('#firstName').fill('Alpha');
      await form.locator('#lastName').fill('Sample');
      await form.locator('#phone').fill('2025550101');
      await form.getByRole('combobox').first().click();
      await tab.getByRole('option', { name: /Long Review/ }).click();
      await form.getByRole('combobox').nth(1).click();
      await tab.getByRole('option', { name: /Synthetic Office/ }).click();
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0,10);
      await form.locator('#preferredDate').fill(tomorrow);
      await form.locator('#preferredTime').fill('09:00');
    }
    assert.equal(await form.locator('label[for="service"]').evaluate(label => label.control?.id), 'service');
    assert.equal(await form.locator('label[for="location"]').evaluate(label => label.control?.id), 'location');
    if (connected) {
      await focusError(booking,form.getByRole('button',{name:'Submit Appointment Request'}),form.locator('#firstName'));
      await form.locator('#firstName').press('Tab');
      assert.equal(await booking.evaluate(() => document.activeElement.id),'lastName');
      await scan(booking,'booking error');
    }
    await fillBooking();
    let lostId;
    await booking.route('**/rpc/public_create_appointment_once', async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      lostId = (await response.json()).appointment_id;
      await route.abort('failed');
    }, { times: 1 });
    const submit = form.getByRole('button', { name: 'Submit Appointment Request' });
    await submit.click();
    await booking.getByText(/Try again with the same details/i).first().waitFor();
    await booking.reload();
    await fillBooking();
    await submit.click();
    const dialog = booking.getByRole('dialog');
    await dialog.waitFor();
    if (connected) {
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
      assert.match(await dialog.ariaSnapshot(), /APT-[0-9A-F]{8}/);
      await scan(booking,'booking confirmation');
    }
    const code = (await dialog.innerText()).match(/APT-[0-9A-F]{8}/)[0];
    assert.equal(code, 'APT-' + lostId.slice(0,8).toUpperCase());
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM appointments')).rows[0].n, 1);
    console.log('PASS /customer retry after dropped committed response returned the original confirmation');
    const check = await page('/check-in');
    await check.locator('#confirmation-code').fill(code);
    await check.getByRole('button', { name: 'Find Appointment' }).click();
    await check.getByRole('button', { name: 'Check Me In' }).click();
    await check.getByText("You're checked in!", { exact: true }).waitFor();
    const statusA = await page('/status');
    if (connected) {
      await statusA.getByRole('button',{name:'Name & Phone'}).press('Enter');
      assert.equal(await statusA.evaluate(() => document.activeElement.id),'lastName');
      await statusA.getByRole('button',{name:'Confirmation #'}).press('Enter');
      await statusA.locator('#confirmation').fill('APT-00000000');
      await statusA.locator('#confirmation').press('Enter');
      await statusA.getByRole('alert').filter({hasText:/./}).first().waitFor();
      await scan(statusA,'remote lookup error');
    }
    await statusA.locator('#confirmation').fill(code);
    await statusA.getByRole('button', { name: 'Find My Status' }).click();
    await statusA.getByText('#1', { exact: true }).waitFor();
    const kiosk = await page('/kiosk');
    if (connected) await scan(kiosk,'kiosk locations');
    await kiosk.getByRole('button', { name: /Synthetic Office/ }).press('Enter');
    await kiosk.getByRole('button', { name: /Short Visit/ }).press('Space');
    if (connected) {
      await focusError(kiosk,kiosk.getByRole('button',{name:'Generate Ticket'}),kiosk.locator('#firstName'));
      await scan(kiosk,'kiosk form error');
    }
    await kiosk.locator('#firstName').fill('Beta');
    await kiosk.locator('#lastName').fill('Example');
    await kiosk.locator('#phone').fill('2025550102');
    const arrival = kiosk.waitForResponse(r => r.url().endsWith('/rpc/public_create_appointment_once'));
    const atWalk = Date.now();
    await kiosk.getByRole('button', { name: 'Generate Ticket' }).click();
    const walk = await (await arrival).json();
    await kiosk.getByText('#2', { exact: true }).waitFor();

    async function observed(label, at, fn) {
      await fn();
      const elapsed = Date.now() - at;
      console.log('PASS', label, elapsed + 'ms');
      assert.ok(elapsed < (connected ? 2000 : 8000), label + ' exceeded freshness target');
    }
    const ticket = (tab, id) => tab.getByText('#' + id.slice(-8).toUpperCase(), { exact: true });
    const row = (name) => staff.getByRole('row').filter({ hasText: name });
    await Promise.all([
      observed('signage saw walk-in', atWalk, () => ticket(sign,walk.appointment_id).waitFor()),
      observed('staff saw walk-in', atWalk, () => row('Beta Example').waitFor()),
    ]);
    if (connected) await staff.getByRole('status').getByText(/joined the queue/).waitFor();
    const statusB = await page('/status');
    await statusB.locator('#confirmation').fill(walk.confirmation_code);
    const statusRegions = await trackCustomerStatus(statusB);
    await statusB.locator('#confirmation').press('Enter');
    await statusB.getByText('#2', { exact: true }).waitFor();
    await statusB.getByText(/37 min wait/).waitFor();
    await checkCustomerPosition(statusB, statusRegions, 2, 37);
    for (const [name,id] of [['Alpha Sample',lostId],['Beta Example',walk.appointment_id]]) {
      assert.equal(await row(name).count(),1);
      assert.equal(await ticket(sign,id).count(),1);
    }
    const mobile = await page('/mobile-queue?appointment=' + walk.appointment_id);
    await mobile.getByRole('tab', {name:'Progress'}).click();
    await mobile.getByText('37m', {exact:true}).waitFor();
    await mobile.getByText('8m', {exact:true}).waitFor();
    if (connected) {
      await mobile.getByRole('tab', {name:/settings/i}).click();
      await mobile.getByRole('switch', {name:'Alerts on this device'}).check();
      await mobile.reload();
      await mobile.getByRole('tab', {name:/settings/i}).click();
      assert.ok(await mobile.getByRole('switch', {name:'Alerts on this device'}).isChecked());
      await mobile.getByRole('tab', {name:'Progress'}).click();
      console.log('PASS mobile distinguishes 37-minute wait from 8-minute service, device alert preference survives reload');
    }
    if (!connected) await kiosk.getByRole('button',{name:'More time'}).press('Enter');
    await staff.getByRole('button', { name: 'Call Next Customer' }).click();
    await row('Beta Example').getByText('37 min', {exact:true}).waitFor();
    await sign.getByText('37 min estimated wait', {exact:true}).waitFor();
    if (!connected) await kiosk.getByRole('button',{name:'More time'}).press('Enter');
    const atServed = Date.now();
    await staff.getByRole('button', { name: 'Mark Served' }).click();

    await Promise.all([
      observed('mobile progress wait reached zero', atServed, () => mobile.getByText('0m', {exact:true}).waitFor()),
      observed('kiosk moved to #1', atServed, () => kiosk.getByText('#1', {exact:true}).waitFor()),
      observed('staff removed served row', atServed, () => row('Alpha Sample').waitFor({ state:'detached' })),
      observed('signage removed served ticket', atServed, () => ticket(sign,lostId).waitFor({state:'detached'})),
      observed('customer A saw completion', atServed, () => statusA.getByText('Service Completed', {exact:true}).waitFor()),
      observed('customer B moved to #1', atServed, () => statusB.getByText('#1', {exact:true}).waitFor()),
    ]);
    await statusB.getByText(/0 min wait/).waitFor();
    await checkCustomerPosition(statusB, statusRegions, 1, 0);
    await row('Beta Example').getByText('0 min', {exact:true}).first().waitFor();
    await sign.getByText('0 min estimated wait', {exact:true}).waitFor();
    assert.equal(await row('Beta Example').count(),1);
    assert.equal(await ticket(sign,walk.appointment_id).count(),1);
    const { rows } = await pool.query('SELECT public_find_appointment(p_code=>$1) AS next', [walk.confirmation_code]);
    assert.equal(rows[0].next.estimated_wait_minutes,0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM appointments')).rows[0].n,2);
    assert.equal(sockets.deliveries > 0, connected);
    console.log('PASS two distinct tickets, 37-minute wait to zero, no page reloads');
    if (connected) await checkTicket(kiosk, walk.confirmation_code, () => pool.query(
      'UPDATE appointments SET status=status WHERE id=$1', [walk.appointment_id]));
    await checkConnectionAnnouncements(statusB, statusRegions, sockets, connected);
    await statusRegions.dispose();
    if (connected) {
      await scan(statusB,'remote live status');
      await checkLocalizedStatus(page,origin,walk.confirmation_code);
      const lookup = await page('/appointment-lookup');
      await lookup.locator('#confirmation').fill(code);
      await lookup.getByRole('button', {name:'Find Appointment',exact:true}).click();
      await lookup.getByRole('heading', {name:'Alpha Sample'}).waitFor();
      await lookup.getByText('Completed', {exact:true}).waitFor();
      await lookup.context().close();
      for (const [path, heading] of [
        ['/pricing','Plans that grow with your queue'], ['/unavailable-fixture','404'],
        ['/unauthorized','Access Denied'],
      ]) {
        const tab = await page(path);
        await tab.getByRole('heading', {name:heading, exact:true}).first().waitFor();
        await tab.context().close();
      }
      for (const route of ['/new-appointment', '/profile', '/design-system', '/design-system/index']) {
        const guest = await page(route);
        await guest.waitForURL(origin + '/auth');
        await guest.context().close();
      }
      console.log('PASS appointment lookup by code, public information routes and signed-in route guards');
      const virtual = await page('/virtual-queue');
      await virtual.locator('#location').click();
      await virtual.getByRole('option', {name:/Synthetic Office/}).click();
      await virtual.locator('#service').click();
      await virtual.getByRole('option', {name:/Long Review/}).click();
      await virtual.locator('#name').fill('Virtual Sample');
      await virtual.locator('#phone').fill('2025550104');
      await virtual.getByRole('button', {name:'Join Virtual Queue'}).click();
      await virtual.getByText('Scheduled', {exact:true}).waitFor();
      assert.equal(await virtual.getByText('#2', {exact:true}).count(), 0);
      const upcoming = (await pool.query("SELECT a.id FROM appointments a JOIN customers c ON c.id=a.customer_id WHERE c.phone='2025550104' OR c.first_name='Virtual'")).rows;
      assert.equal(upcoming.length, 1);
      const screen = sign.context();
      assert.ok(sockets.subscribed(screen));
      sockets.interrupt(screen);
      // Hold board reads during the outage so polling cannot mask a missed event.
      await sign.route('**/rpc/public_signage_board', req => sockets.subscribed(screen) ? req.continue() : req.abort());
      await virtual.getByRole('button', {name:/Check In/}).click();
      await virtual.getByText('#2', {exact:true}).waitFor();
      assert.equal(await ticket(sign,upcoming[0].id).count(),0);
      const restoredAt = Date.now();
      sockets.resume(screen);
      while (!sockets.subscribed(screen) && Date.now() - restoredAt < 20000) await delay(50);
      assert.ok(sockets.subscribed(screen), 'signage must resubscribe');
      await observed('signage recovered missed ticket after rejoin', Date.now(), () => ticket(sign,upcoming[0].id).waitFor());
      await sign.unroute('**/rpc/public_signage_board');
      await virtual.getByRole('button', {name:'Leave Queue'}).click();
      await virtual.getByText('Cancelled', {exact:true}).waitFor();
      assert.equal((await pool.query("SELECT count(*) FROM appointments WHERE status='cancelled'")).rows[0].count,'1');
      await virtual.context().close();
      console.log('PASS virtual booking, check-in and confirmed database cancellation');
      // Exercise the UI with local Auth protocol responses; never send an email.
      const auth = await page('/auth');
      const email = 'signin@example.invalid', password = randomUUID(), replacement = randomUUID();
      const accessToken = token({role:'authenticated', sub:ids.staff});
      const user = {id:ids.staff, role:'authenticated', aud:'authenticated', email,
        app_metadata:{}, user_metadata:{}, created_at:new Date().toISOString()};
      const session = {access_token:accessToken, refresh_token:randomUUID(), token_type:'bearer', expires_in:3600, user};
      let recovered = false, updated = false;
      await auth.context().route(origin + '/auth/v1/**', async r => {
        const url = new URL(r.request().url()), method = r.request().method();
        let json, status = 200;
        if (url.pathname.endsWith('/recover')) {
          assert.equal(url.searchParams.get('redirect_to'), origin + '/reset-password');
          assert.equal(r.request().postDataJSON().email, email);
          recovered = true; json = {};
        } else if (url.pathname.endsWith('/token') && url.searchParams.get('grant_type') === 'password') {
          const body = r.request().postDataJSON();
          if (body.email === email && body.password === password) json = session;
          else {status = 400; json = {error:'invalid_grant', error_description:'Invalid login credentials'};}
        } else if (url.pathname.endsWith('/user') && method === 'GET') json = user;
        else if (url.pathname.endsWith('/user') && method === 'PUT') {
          assert.equal(r.request().headers().authorization, 'Bearer ' + accessToken);
          assert.equal(r.request().postDataJSON().password, replacement);
          updated = true; json = user;
        } else if (url.pathname.endsWith('/logout')) json = {};
        else {status = 404; json = {};}
        await r.fulfill({status, json});
      });
      await auth.getByRole('button', {name:'Forgot your password?'}).click();
      await auth.locator('#reset-email').fill(email);
      await auth.getByRole('button', {name:'Send Reset Instructions'}).click();
      await auth.getByRole('button', {name:'Back to Sign In'}).waitFor();
      assert.ok(recovered);
      await auth.getByRole('button', {name:'Back to Sign In'}).click();
      await auth.locator('input[type=email]').fill(email);
      await auth.locator('input[type=password]').fill(password);
      await auth.getByRole('button', {name:'Sign In', exact:true}).click();
      await auth.waitForURL(origin + '/staff');
      await auth.getByRole('button', { name:'Call Next Customer' }).waitFor();
      await auth.goto(origin + '/reset-password');
      await auth.locator('#new-password').fill(replacement);
      await auth.locator('#confirm-password').fill(replacement);
      await auth.getByRole('button', {name:'Update Password'}).click();
      await auth.getByText('Password Updated Successfully', {exact:true}).waitFor();
      assert.ok(updated);
      await auth.context().close();
      console.log('PASS auth form sign-in, recovery request target and authenticated password update via local Auth fixture');
      const translated = await page('/digital-signage?location=' + ids.site);
      await translated.evaluate(() => localStorage.setItem('i18nextLng', 'es'));
      await translated.reload();
      await translated.getByText('Estadísticas de la fila', {exact:true}).waitFor();
      assert.equal(await translated.locator('html').getAttribute('lang'), 'es');
      await translated.getByRole('button', {name:'Vista compacta'}).focus();
      await translated.keyboard.press('Enter');
      await translated.getByRole('button', {name:'Vista completa'}).waitFor();
      await translated.context().close();
      console.log('PASS signage Spanish, document language, keyboard-operated display modes');
      const anon = await page('/admin');
      await anon.waitForURL(origin + '/auth');
      const clerk = await page('/admin', ids.staff);
      await clerk.waitForURL(origin + '/staff');
      async function editDuration(tab, allowed) {
        await tab.getByRole('button', {name:/Locations & Services/}).first().click();
        await tab.getByRole('tab', {name:'Services', exact:true}).click();
        const service = tab.getByRole('row').filter({hasText:'Long Review'});
        await service.getByRole('button', {name:'Edit', exact:true}).click();
        const dialog = tab.getByRole('dialog');
        await dialog.getByLabel('Duration (minutes)').fill('42');
        await dialog.getByRole('button', {name:'Update', exact:true}).click();
        if (allowed) {
          await dialog.waitFor({state:'hidden'});
          await service.getByText('42 min', {exact:true}).waitFor();
        } else {
          await tab.getByText(/Failed to update service/).first().waitFor();
          await dialog.getByLabel('Duration (minutes)').waitFor();
          await dialog.getByRole('button', {name:'Cancel', exact:true}).click();
          await dialog.waitFor({state:'hidden'});
        }
        assert.equal((await pool.query('SELECT duration FROM services WHERE id=$1',[ids.long])).rows[0].duration, allowed ? 42 : 37);
        console.log('PASS service editor', allowed ? 'persisted authorized edit' : 'surfaced denied edit without changing duration');
      }
      const directoryActor = randomUUID();
      await pool.query("INSERT INTO profiles(id,email,first_name,last_name,status) VALUES ($1,'directory@example.invalid','Directory','Example','active')",[directoryActor]);
      await pool.query("INSERT INTO user_roles VALUES ($1,'manager'), ($1,'staff')",[directoryActor]);
      async function checkDirectory(tab, allowed) {
        await tab.goto(origin + '/power-user');
        await tab.getByRole('button', {name:/User Administration/}).first().click();
        await tab.getByRole('textbox', {name:'Search profiles by email'}).fill('directory@example.invalid');
        await tab.getByRole('combobox', {name:'Filter by role'}).click();
        await tab.getByRole('option', {name:'Manager', exact:true}).click();
        const member = tab.getByRole('row').filter({hasText:'directory@example.invalid'});
        await member.getByText('manager, staff', {exact:true}).waitFor();
        assert.equal(await member.count(), 1);
        await member.getByRole('button', {name:'Edit name'}).click();
        const dialog = tab.getByRole('dialog');
        await dialog.getByLabel('First name').fill('Reviewed');
        await dialog.getByRole('button', {name:'Save name'}).click();
        if (allowed) await member.getByText('Reviewed Example', {exact:true}).waitFor();
        else {
          await dialog.getByRole('alert').filter({hasText:'Could not save'}).waitFor();
          await tab.keyboard.press('Escape');
        }
        const original = await pool.query('SELECT first_name FROM profiles WHERE id=$1',[directoryActor]);
        assert.equal(original.rows[0].first_name,allowed ? 'Reviewed' : 'Directory');
        assert.equal((await pool.query('SELECT count(*) FROM user_roles WHERE user_id=$1',[directoryActor])).rows[0].count, '2');
        console.log('PASS directory shows both roles once, preserves assignments on', allowed ? 'allowed name edit' : 'denied name edit');
      }
      await seedReport(staff, pool, ids);
      for (const [roles, route, expected] of [
        [['customer'], '/staff', '/'], [['manager'], '/admin', '/performance-report'],
        [['power_user'], '/admin', '/power-user'], [['staff','power_user'], '/power-user', '/power-user'],
        [['admin'], '/admin', '/admin'],
      ]) {
        const actor = randomUUID();
        await pool.query('INSERT INTO profiles(id) VALUES ($1)', [actor]);
        for (const role of roles) await pool.query('INSERT INTO user_roles VALUES ($1,$2)', [actor, role]);
        const tab = await page(route, actor);
        await tab.waitForURL(origin + expected);
        if (expected === '/power-user') await tab.getByRole('button', { name: /Services/i }).first().waitFor();
        if (roles.length === 1 && roles[0] === 'power_user') {
          await editDuration(tab, false);
          await checkDirectory(tab, false);
        }
        if (roles.length === 2) {
          const profile = await page('/profile', actor);
          for (const role of roles) await profile.getByText(role, {exact:true}).first().waitFor();
          await profile.context().close();
          await tab.getByRole('button', {name:'New Appointment',exact:true}).first().click();
          await tab.waitForURL(origin + '/new-appointment');
          await fillBooking(tab);
          await tab.locator('#firstName').fill('Gamma');
          await tab.locator('#phone').fill('2025550106');
          await tab.locator('#additionalNotes').fill('Synthetic signed-in booking.');
          const receipt = tab.waitForResponse(res => res.url().endsWith('/rpc/public_create_appointment_once'));
          await tab.getByRole('button', {name:'Submit Appointment Request'}).click();
          const result = await (await receipt).json();
          await tab.getByRole('dialog').getByText(result.confirmation_code, {exact:true}).waitFor();
          const saved = await pool.query('SELECT c.first_name, a.notes FROM appointments a JOIN customers c ON a.customer_id=c.id WHERE a.id=$1', [result.appointment_id]);
          assert.deepEqual(saved.rows, [{first_name:'Gamma', notes:'Synthetic signed-in booking.'}]);
          console.log('PASS combined-role profile and protected New Appointment quick action stored customer details and returned receipt');
        }
        if (expected === '/performance-report') await checkReport(tab, false);
        if (expected === '/admin') {
          const report = await page('/performance-report', actor);
          await checkReport(report, true);
          await report.context().close();
          await checkAccounts({tab,origin,api,pool,actor,staffId:ids.staff,token});
          await tab.getByRole('button', {name:'SMS Commands', exact:true}).first().click();
          await tab.locator('#sms-test-message').fill('CANCEL');
          await tab.getByRole('button', {name:'Test', exact:true}).click();
          await tab.getByText('Your sample appointment has been cancelled.').waitFor();
          await tab.getByText(origin + '/functions/v1/sms-webhook', {exact:true}).waitFor();
          assert.equal((await pool.query("SELECT count(*) FROM appointments WHERE status='cancelled'")).rows[0].count,'1');
          await tab.getByRole('navigation', {name:'Admin sections'}).getByRole('button', {name:'Settings', exact:true}).click();
          await tab.getByRole('button', {name:'Run Health Check', exact:true}).click();
          await tab.waitForURL(origin + '/backend-health');
          await tab.getByRole('button', {name:'Run Health Check'}).click();
          await tab.getByRole('heading', {name:'Summary', exact:true}).waitFor();
          assert.equal(await tab.getByText('Read request succeeded', {exact:true}).count(), 0);
          await tab.getByText('Admin statistics endpoint', {exact:true}).waitFor();
          for (const [path, headline] of [['/design-system','QueueFlow Design System'],['/design-system/index','Protecting County Consumers']]) {
            const design = await page(path, actor);
            await design.getByRole('heading', {name:headline, exact:true}).first().waitFor();
            await design.context().close();
          }
          const serviceAdmin = await page('/power-user', actor);
          await editDuration(serviceAdmin, true);
          await checkDirectory(serviceAdmin, true);
          await serviceAdmin.context().close();
        }
        console.log('PASS portal', roles.join('+'), route, '->', expected);
        await tab.context().close();
      }
      await checkCatalog({page, origin, pool, ids, fillBooking});
    }
    assert.deepEqual(sockets.appointmentSubscriptions, [], 'Portals subscribe to revisions without appointment payloads');
    assert.deepEqual(issues, [], 'Automated WCAG checks');
  } finally {
    await browser?.close();
    await server?.close();
    await auth?.close();
    await services?.close();
    await sockets?.close();
    if (rest.pid && rest.exitCode === null && rest.signalCode === null) {
      const stopped = new Promise(resolve => rest.once('close', resolve));
      rest.kill();
      await stopped;
    }
  }
});
