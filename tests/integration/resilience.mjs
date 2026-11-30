import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function verifyOutage({ page, pool, ids, sockets, origin }) {
  async function join(first, phone) {
    await pool.query("SELECT public_create_appointment($1,'Fixture',$2,p_location_id=>$3,p_service_id=>$4,p_check_in=>true)",
      [first, phone, ids.site, ids.long]);
  }
  await pool.query('UPDATE locations SET max_capacity=12 WHERE id=$1', [ids.site]);
  await join('Before', '2025550131');
  const tab = await page('/staff', ids.staff);
  const screen = tab.context();
  const probePath = origin + '/rest/v1/rpc/queue_revision_token';
  const queuePath = origin + '/rest/v1/rpc/employee_daily_queue';
  let probes = 0, reads = 0;
  const probeTimes = [];
  tab.on('request', request => {
    if (request.url() === probePath) { probes++; probeTimes.push(Date.now()); }
    if (request.url() === queuePath) reads++;
  });
  const row = name => tab.getByRole('row').filter({hasText: name + ' Fixture'});
  const banner = tab.locator('[data-queue-connection] p');
  await row('Before').waitFor();
  await delay(600);
  assert.ok(sockets.subscribed(screen));
  const healthy = [probes, reads];
  await delay(6600);
  assert.deepEqual([probes, reads], healthy, 'Idle healthy socket must not poll');

  const first = tab.waitForResponse(probePath);
  const silentAt = Date.now();
  sockets.silence(screen); // Keep the TCP socket open and drop messages and heartbeat replies.
  await join('Silent', '2025550134');
  assert.match(await (await first).json(), /^[a-f0-9]{32}$/);
  await row('Silent').waitFor();
  const detected = Date.now() - silentAt;
  assert.ok(detected < 13000, 'Half-open socket detection and catch-up took ' + detected + ' ms');
  console.log('PASS silent socket loss to visible staff arrival', detected, 'ms');
  await tab.locator('[data-queue-connection=polling]').waitFor();
  await delay(500);
  const idle = [probes, reads];
  await delay(6800);
  assert.ok(probes-idle[0] >= 1 && probes-idle[0] <= 3);
  assert.equal(reads, idle[1], 'Unchanged revisions must not reload the employee queue');

  // Headless engines do not agree about visibility across independent contexts.
  // Exercise the Page Visibility API events consumed by the app and query library.
  async function visibility(hidden) {
    await tab.evaluate(hidden => {
      Object.defineProperty(document,'hidden',{ configurable:true, value:hidden });
      Object.defineProperty(document,'visibilityState',{ configurable:true, value:hidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  }
  await visibility(true);
  const background = [probes, reads];
  await join('Hidden', '2025550132');
  await delay(3800);
  assert.deepEqual([probes, reads], background, 'Hidden tab must suspend refreshes');
  await visibility(false);
  await row('Hidden').waitFor({timeout:6000});

  // Verify the failure backoff, then withhold the data read across rejoin.
  await tab.route(probePath, route => route.fulfill({status:503,json:{message:'Synthetic outage'}}));
  await tab.locator('[data-queue-connection=stale]').waitFor();
  const failedCount = probes;
  await delay(4200);
  assert.equal(probes, failedCount, 'Back off after an HTTP error');
  await tab.waitForRequest(probePath);
  assert.ok(probeTimes.at(-1) - probeTimes.at(-2) >= 5800);
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await tab.route(queuePath, async route => { await hold; await route.continue(); });
  await join('Recovered', '2025550133');
  const caughtUp = tab.waitForRequest(queuePath);
  sockets.resume(screen);
  await caughtUp;
  assert.ok(sockets.subscribed(screen));
  assert.equal(await row('Recovered').count(), 0);
  assert.ok(await banner.isVisible(), 'Keep the warning until the scoped read completes');
  release();
  await row('Recovered').waitFor();
  await banner.waitFor({state:'detached'});
  const recovered = probes;
  await delay(3700);
  assert.equal(probes, recovered, 'Stop outage probes after rejoin');
  assert.deepEqual(sockets.appointmentSubscriptions, []);
  await screen.close();
  console.log('PASS healthy idle and hidden tab zero periodic reads, unchanged outage revisions zero queue reads, HTTP backoff and visible catch-up on reconnect');
}
