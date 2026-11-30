import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export async function checkQueueLoad({pool, ids, page, api, token, connected}) {
  const branch = randomUUID(), express = randomUUID();
  await pool.query('UPDATE locations SET max_capacity=80 WHERE id=$1',[ids.site]);
  await pool.query("INSERT INTO locations VALUES ($1,'Second Office','Other Lane','open',10,1,0)",[branch]);
  await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'Express',NULL,12)",[express]);
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[ids.staff,branch]);
  const [staff, board, second] = await Promise.all([
    page('/staff',ids.staff),page('/digital-signage?location='+ids.site),page('/digital-signage?location='+branch),
  ]);
  const next = staff.getByRole('button',{name:'Call Next Customer'});
  await next.waitFor();
  await Promise.all([board.getByText('Synthetic Office',{exact:true}).first().waitFor(),second.getByText('Second Office',{exact:true}).first().waitFor()]);
  const auth = token({role:'anon'});
  let reads = 0, probes = 0;
  staff.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/rest/v1/rpc/employee_daily_queue') reads++;
    if (path === '/rest/v1/rpc/queue_revision_token') probes++;
  });
  const headers = {authorization:'Bearer '+auth,'content-type':'application/json'};
  async function join(n, site, service, retry=false) {
    const first = 'Guest'+String(n).padStart(3,'0');
    const body = JSON.stringify({p_request_id:randomUUID(),p_first_name:first,p_last_name:'Fixture',
      p_phone:'202555'+String(n).padStart(4,'0'),p_location_id:site,p_service_id:service,p_check_in:true});
    const send = async () => {
      const response = await fetch(api+'/rpc/public_create_appointment_once',{method:'POST',headers,body});
      assert.equal(response.status,200,'Synthetic arrival '+n);
      return response.json();
    };
    const [receipt,duplicate] = await Promise.all([send(),...(retry ? [send()] : [])]);
    if (duplicate) assert.equal(duplicate.appointment_id,receipt.appointment_id);
    return {...receipt,first};
  }
  const heads = [];
  for (let n=0; n<4; n++) heads.push(await join(n,ids.site,n%2 ? ids.short : ids.long));
  const before = reads, batchStart = performance.now();
  const tickets = [];
  for (let n=4; n<60; n+=8) {
    const burst = await Promise.all(Array.from({length:8},(_,i)=>join(n+i,ids.site,i%2 ? ids.short : ids.long,i===0)));
    tickets.push(...burst);
  }
  const duration = Math.round(performance.now()-batchStart);
  const row = name=>staff.getByRole('row').filter({hasText:name+' Fixture'});
  const marker = (tab,ticket)=>tab.getByText('#'+ticket.ticket_number,{exact:true});
  await staff.getByRole('region',{name:'Queue activity'}).getByRole('row').nth(60).waitFor({timeout:connected ? 2000 : 8000});
  await row('Guest059').waitFor();
  assert.equal(new Set([...heads,...tickets].map(t=>t.appointment_id)).size,60);
  assert.equal((await pool.query('SELECT count(*) FROM appointments')).rows[0].count,'60');
  assert.ok(reads-before < (connected ? 56 : 4),'Too many full employee reads during burst');
  console.log('PASS 56 arrivals in seven batches of eight with seven concurrent duplicate requests;',duration,'ms;',reads-before,'staff appointment reads by convergence');
  if (!connected) {
    await staff.locator('[data-queue-connection=polling]').waitFor();
    await second.locator('[data-queue-connection=polling]').waitFor();
  }
  const status = await page('/status');
  await status.locator('#confirmation').fill(heads[3].confirmation_code);
  await status.getByRole('button',{name:'Find My Status'}).click();
  await status.getByText('#4',{exact:true}).waitFor();
  await status.getByText(/82 min wait/).waitFor();
  const metrics = new Map();
  async function observe(key, start, change) {
    await change;
    const elapsed = Math.round(performance.now()-start);
    metrics.set(key,[...(metrics.get(key) || []),elapsed]);
    assert.ok(elapsed < (connected ? 2000 : 8000),key+' took '+elapsed+'ms');
  }
  let lastProbe;
  for (let i=0; i<3; i++) {
    const start = performance.now();
    const probe = await join(60+i,branch,express);
    lastProbe = probe;
    assert.equal(probe.position,i+1);
    assert.equal(probe.estimated_wait_minutes,i*12);
    await Promise.all([observe('join to staff',start,row(probe.first).waitFor()),observe('join to signage',start,marker(second,probe).waitFor())]);
    assert.equal(await marker(board,probe).count(),0);
    assert.equal(await marker(second,heads[i]).count(),0);
    await next.click();
    const serve = staff.getByRole('button',{name:'Mark Served'});
    await serve.waitFor();
    const servedAt = performance.now();
    await serve.click();
    await Promise.all([
      observe('serve to staff',servedAt,row(heads[i].first).waitFor({state:'detached'})),
      observe('serve to signage',servedAt,marker(board,heads[i]).waitFor({state:'detached'})),
      observe('serve to status',servedAt,status.getByText('#'+(3-i),{exact:true}).waitFor()),
    ]);
    await status.getByText(new RegExp('(?:^|[^0-9])'+[45,37,0][i]+' min wait')).waitFor();
  }
  if (connected) {
    const remote = await page('/status');
    await remote.locator('#confirmation').fill(lastProbe.confirmation_code);
    await remote.getByRole('button',{name:'Find My Status'}).click();
    await remote.getByText(/24 min wait/).waitFor();
    await second.getByText('24 min estimated wait',{exact:true}).waitFor();
    const changed = performance.now();
    await pool.query('UPDATE services SET duration=19 WHERE id=$1',[express]);
    await Promise.all([
      observe('shared duration to signage', changed, second.getByText('38 min estimated wait',{exact:true}).waitFor()),
      observe('shared duration to status', changed, remote.getByText(/38 min wait/).waitFor()),
    ]);
    await remote.context().close();
  }
  const final = await pool.query("SELECT status, count(*)::int AS n FROM appointments GROUP BY status ORDER BY status::text");
  assert.deepEqual(final.rows,[{status:'checked_in',n:60},{status:'completed',n:3}]);
  if (connected) assert.equal(probes, 0, 'Healthy socket must not issue fallback probes');
  console.log('PASS staff HTTP reads during load:', probes, 'revision checks,', reads, 'queue reads');
  for (const [label,samples] of metrics) console.log(connected ? 'CONNECTED' : 'POLLING',label,'ms',samples.join(','));
}
