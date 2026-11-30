import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scan } from './accessibility.mjs';

async function reflow(tab, screen) {
  const size = await tab.evaluate(() => ({width:document.documentElement.clientWidth, content:document.documentElement.scrollWidth}));
  assert.ok(size.content <= size.width + 1, screen + ' overflows: ' + JSON.stringify(size));
}

export async function checkEmployees({page, origin, pool, ids}) {
  const adminId = randomUUID();
  await pool.query('INSERT INTO profiles(id) VALUES ($1)',[adminId]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'admin')",[adminId]);
  await pool.query("SELECT public_create_appointment_once($1,'Alex','Sample','2025550104',NULL,$2,$3,p_check_in=>true)",[randomUUID(),ids.short,ids.site]);
  await pool.query(`INSERT INTO staff_notification_queue(staff_id,title,message,type,expires_at)
    VALUES ($1,'Own fixture alert','Routine check','fixture',now()+interval '1 hour'),
           ($2,'Other fixture alert','Routine check','fixture',now()+interval '1 hour')`,[ids.staff,ids.other]);
  const staff = await page('/staff',ids.staff,'UTC',{width:320,height:740});
  // Headless engines differ in their default notification permission. Exercise the
  // visible opt-in control without raising a system prompt or sending a message.
  await staff.addInitScript(() => {
    window.deviceAlertRequests = 0;
    Object.defineProperty(window, 'Notification', { configurable: true, value: class {
      static permission = 'default';
      static async requestPermission() { window.deviceAlertRequests++; return 'denied'; }
    } });
  });
  await staff.reload();
  const pause = staff.getByRole('button',{name:'Take Break',exact:true});
  await pause.waitFor();
  await reflow(staff,'staff');
  const scroll = staff.getByRole('region',{name:'Queue activity'});
  await scroll.focus();
  await staff.keyboard.press('ArrowRight');
  await staff.waitForFunction(() => document.activeElement?.scrollLeft > 0);
  await scan(staff,'staff narrow queue');
  const menu = staff.getByRole('button',{name:'Toggle Sidebar'});
  await menu.press('Enter');
  await staff.getByRole('dialog',{name:'Navigation'}).waitFor();
  await scan(staff,'staff navigation');
  assert.equal(await staff.locator('[data-sidebar=trigger]').getAttribute('aria-expanded'),'true');
  await staff.keyboard.press('Escape');
  await staff.waitForFunction(() => document.activeElement?.getAttribute('data-sidebar') === 'trigger');
  await menu.press('Enter');
  await staff.getByRole('button',{name:'Search queue'}).press('Enter');
  const search = staff.getByRole('searchbox');
  await search.fill('absent');
  await staff.getByText('No matching customers',{exact:true}).waitFor();
  await search.fill('aLeX');
  await staff.getByRole('row').filter({hasText:'Alex Sample'}).waitFor();
  await menu.press('Enter');
  await staff.getByRole('button',{name:'Queue activity'}).press('Enter');
  await staff.getByRole('button',{name:'Call Next Customer'}).press('Enter');
  await staff.getByRole('button',{name:'Mark Served'}).press('Enter');
  await staff.getByRole('row').filter({hasText:'Alex Sample'}).getByText('Completed',{exact:true}).waitFor();
  assert.equal((await pool.query("SELECT count(*) FROM staff_actions WHERE action_type IN ('call_customer','mark_served')")).rows[0].count,'2');
  const feed = r=>r.fulfill({status:503,json:{message:'Synthetic interruption'}});
  const path = origin+'/rest/v1/rpc/employee_daily_queue';
  await staff.route(path,feed);
  await staff.getByRole('button',{name:'Refresh',exact:true}).press('Enter');
  await staff.getByRole('alert').filter({hasText:'Queue activity could not be loaded.'}).waitFor();
  assert.equal(await staff.getByRole('button',{name:'Call Next Customer'}).count(),0);
  await staff.unroute(path,feed);
  await staff.getByRole('button',{name:'Retry',exact:true}).press('Enter');
  await staff.getByRole('row').filter({hasText:'Alex Sample'}).waitFor();
  const bell = staff.getByRole('button',{name:/Notifications/});
  await bell.press('Enter');
  const inbox = staff.getByRole('dialog',{name:'Notifications'});
  await inbox.getByText('Own fixture alert').waitFor();
  assert.equal(await inbox.getByText('Other fixture alert').count(),0);
  const title = inbox.getByRole('heading',{name:'Notifications'});
  await staff.waitForFunction(() => document.activeElement === document.querySelector('[role="dialog"] h2'));
  assert.ok(await title.isVisible());
  assert.equal(await staff.evaluate(() => window.deviceAlertRequests),0);
  await inbox.getByRole('button',{name:'Close'}).focus();
  await staff.keyboard.press('Escape');
  await inbox.waitFor({state:'hidden'});
  await staff.waitForFunction(() => document.activeElement?.getAttribute('aria-haspopup') === 'dialog' &&
    document.activeElement?.textContent.includes('Notifications'));
  await bell.press('Enter');
  await inbox.getByRole('button',{name:'Close',exact:true}).press('Enter');
  await inbox.waitFor({state:'hidden'});
  assert.equal(await staff.evaluate(() => window.deviceAlertRequests),0);
  console.log('PASS notification inbox keyboard dismissal, trigger focus return and explicit-only device permission');
  await pause.press('Enter');
  const start = staff.getByRole('dialog').getByRole('button',{name:/Start .* min break/});
  await scan(staff,'staff break dialog');
  const availability = origin+'/rest/v1/rpc/set_my_staff_availability';
  await staff.route(availability,r=>r.fulfill({status:503,json:{message:'Synthetic interruption'}}),{times:1});
  await start.press('Enter');
  await staff.getByRole('dialog').getByRole('alert').filter({hasText:'There was a problem setting your break status'}).waitFor();
  assert.equal((await pool.query('SELECT availability_status FROM profiles WHERE id=$1',[ids.staff])).rows[0].availability_status,'available');
  await start.press('Enter');
  await staff.getByRole('dialog').waitFor({state:'hidden'});
  await staff.getByRole('button',{name:'Set Active',exact:true}).press('Enter');
  await pause.waitFor();
  await staff.context().close();

  const admin = await page('/admin',adminId,'UTC',{width:390,height:844});
  const accounts = admin.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:'Accounts'});
  await accounts.waitFor();
  await reflow(admin,'admin');
  await scan(admin,'admin narrow dashboard');
  const settings = admin.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:'Settings',exact:true});
  const hours = admin.getByRole('group',{name:'Office hours',exact:true});
  const settingsWrites = [];
  const observeSettings = request => {
    const path = new URL(request.url()).pathname;
    if (['POST','PATCH','PUT','DELETE'].includes(request.method()) &&
        ['/rest/v1/locations','/rest/v1/system_settings'].includes(path)) settingsWrites.push(path);
  };
  admin.on('request',observeSettings);
  for (const reopen of [false,true]) {
    if (reopen) await admin.reload();
    await settings.press('Enter');
    await hours.getByText('Office hours editing is unavailable.',{exact:true}).waitFor();
    assert.equal(await hours.locator('input,select,textarea').count(),0);
    assert.equal(await hours.getByRole('button').count(),0);
  }
  admin.off('request',observeSettings);
  assert.deepEqual(settingsWrites,[]);
  console.log('PASS Admin Settings reports office hours unavailable before and after reload, with no editor, save action or settings write');
  await accounts.press('Enter');
  await admin.getByRole('region',{name:'Accounts',exact:true}).waitFor();
  const email = admin.getByLabel('Email address',{exact:true});
  await email.fill('employee-check@example.invalid');
  const fn = origin+'/functions/v1/admin-provision-account';
  await admin.route(fn,r=>r.fulfill({status:503,json:{result:'disabled'}}));
  await admin.getByRole('button',{name:'Create account',exact:true}).press('Enter');
  await admin.getByRole('status').filter({hasText:/provisioning is disabled/}).waitFor();
  assert.equal(await email.inputValue(),'employee-check@example.invalid');
  await reflow(admin,'accounts');
  await scan(admin,'admin account failure');
  await admin.setViewportSize({width:1024,height:768});
  await reflow(admin,'tablet accounts');
  await admin.context().close();
  const powerId = randomUUID(), offShift = randomUUID();
  await pool.query("INSERT INTO profiles(id,first_name,last_name,status) VALUES ($1,'Portal','Observer','active'),($2,'Unstarted','Shift','active')",[powerId,offShift]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'power_user'),($2,'staff'),($2,'admin')",[powerId,offShift]);
  await pool.query("UPDATE profiles SET first_name='Working',last_name='Clerk' WHERE id=$1",[ids.staff]);
  const power = await page('/power-user',powerId);
  await power.getByRole('button',{name:'Advanced Tools',exact:true}).click();
  await power.getByText('Offline',{exact:true}).waitFor();
  await power.getByRole('tab',{name:'Break Management'}).click();
  const coverage = power.getByRole('tabpanel',{name:'Break Management'});
  await coverage.getByText('Working Clerk').waitFor();
  await coverage.locator('div.justify-between').filter({hasText:'Unstarted Shift'}).getByText('Offline',{exact:true}).waitFor();
  assert.equal(await coverage.getByRole('button',{name:'Set Active'}).count(),0);
  await power.getByRole('tab',{name:'Workload'}).click();
  const workload = power.getByRole('tabpanel',{name:'Workload'});
  const row = name => workload.getByRole('group',{name,exact:true});
  await row('Working Clerk').getByText('Available',{exact:true}).waitFor();
  await row('Unstarted Shift').getByText('Offline',{exact:true}).waitFor();
  assert.equal(await row('Unstarted Shift').count(),1);
  await workload.getByLabel('Assign to Staff').click();
  await power.getByRole('option',{name:/Working Clerk/}).waitFor();
  assert.equal(await power.getByRole('option',{name:/Unstarted Shift/}).count(),0);
  await power.context().close();

  const self = await page('/power-user',adminId);
  await self.getByRole('button',{name:'Advanced Tools',exact:true}).click();
  await self.getByRole('tab',{name:'Break Management'}).click();
  await self.getByRole('button',{name:'Set Active',exact:true}).click();
  await self.getByRole('button',{name:'Take Break',exact:true}).click();
  await self.getByRole('dialog').getByRole('button',{name:/Start .* min break/}).click();
  await self.getByRole('dialog').waitFor({state:'hidden'});
  await self.getByRole('tab',{name:'Performance',exact:true}).click();
  await self.getByText('On Break',{exact:true}).waitFor();
  await self.getByRole('tab',{name:'Break Management'}).click();
  await self.getByRole('button',{name:'Set Active',exact:true}).click();
  await self.getByRole('button',{name:'Take Break',exact:true}).waitFor();
  assert.deepEqual((await pool.query('SELECT availability_status,status FROM profiles WHERE id=$1',[adminId])).rows,
    [{availability_status:'available',status:null}]);
  await self.context().close();
  console.log('PASS Advanced Tools read explicit shifts for visible staff, deduplicated roles and kept standalone Power User out of self-shift actions');
  console.log('PASS employee keyboard, narrow and tablet reflow, failed break retry and provisioning disabled');
}
