import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// Distinct sample sizes catch an unweighted mean of service averages. Over
// 1,000 appointments catch totals accidentally bounded by a REST page.
export async function seedReport(tab, pool, ids) {
  const noon = await tab.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() - 1);
    day.setHours(12, 0, 0, 0);
    return day.toISOString();
  });
  await pool.query(`
    INSERT INTO appointments(status, location_id, service_id, staff_id, scheduled_time, check_in_time, start_time, end_time)
    SELECT 'completed', $1, CASE WHEN n <= 1000 THEN $2::uuid ELSE $3::uuid END, $4, $5, $5,
      $5::timestamptz + wait, $5::timestamptz + wait + interval '5 minutes'
    FROM generate_series(1,1100) n
    CROSS JOIN LATERAL (SELECT CASE WHEN n <= 1000 THEN interval '10 minutes' ELSE interval '50 minutes' END AS wait) times
  `,[ids.site,ids.long,ids.short,ids.staff,noon]);
  // Completion / no-show counting follows the outcome even if the appointment
  // was scheduled outside the report. A legacy completion may lack end_time.
  await pool.query(`INSERT INTO appointments(status,location_id,service_id,assigned_staff_id,scheduled_time,updated_at)
    VALUES ('completed',$1,$2,$3,$4::timestamptz - interval '4 days',$4),
           ('no_show',$1,$2,$3,$4::timestamptz - interval '4 days',$4)`,[ids.site,ids.long,ids.staff,noon]);
}

async function downloadReport(tab, period) {
  const downloaded = tab.waitForEvent('download');
  await tab.getByRole('button',{name:'Export Report'}).press('Enter');
  const file = await downloaded;
  assert.match(file.suggestedFilename(), new RegExp('^performance-report-' + period + '-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json$'));
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function checkReport(tab, canRead) {
  await tab.getByRole('button',{name:'Yesterday', exact:true}).press('Enter');
  assert.equal(await tab.getByRole('button',{name:'Yesterday'}).getAttribute('aria-pressed'),'true');
  if (canRead) {
    await tab.getByRole('tabpanel').getByText('13.6 min',{exact:true}).waitFor();
    for (const total of ['1100','1101','1']) await tab.getByRole('tabpanel').getByText(total,{exact:true}).waitFor();
  } else {
    await tab.getByRole('alert').filter({hasText:/no verified reporting scope/}).waitFor();
    assert.ok(await tab.getByRole('button',{name:'Export Report'}).isDisabled());
    console.log('PASS manager-only report denied with explicit scope message and disabled export');
    return;
  }
  const report = await downloadReport(tab, 'yesterday');
  assert.equal(report.daily.length,1);
  assert.equal(report.daily[0].appointments,1100);
  assert.equal(report.daily[0].completed,1101);
  assert.equal(report.daily[0].no_shows,1);
  assert.equal(report.staff.length,1);
  assert.equal(report.staff[0].appointments_served,1101);
  assert.equal(report.staff[0].average_service_time,5);
  assert.equal(report.staff[0].median_elapsed_minutes,5);
  assert.equal(report.staff[0].duration_samples,1100);
  assert.deepEqual(report.services.map(row=>[row.service_name,row.wait_samples,row.average_wait_time]),
    [['Long Review',1000,10],['Short Visit',100,50]]);
  await tab.getByRole('tab',{name:'Services',exact:true}).click();
  await tab.getByRole('row').filter({hasText:'Long Review'}).getByRole('cell',{name:'1000',exact:true}).waitFor();
  console.log('PASS report UI and downloaded snapshot','1,100 appointments, 1,101 completions, one no-show and 13.6-minute weighted wait');
}

// Exercise the same report, role boundary and downloaded file a supervisor sees.
// The fixture clock gives a real takeover a known assignment interval per clerk.
async function seedHandoff(pool, ids) {
  const db = await pool.connect();
  const visit = randomUUID();
  try {
    await db.query('BEGIN');
    await db.query(`INSERT INTO appointments(id,status,location_id,service_id,assigned_staff_id,scheduled_time,check_in_time,start_time)
      VALUES ($1,'in_progress',$2,$3,$4,now()-interval '9 minutes',now()-interval '8 minutes',now()-interval '7 minutes')`,
      [visit,ids.site,ids.short,ids.staff]);
    await db.query('SET LOCAL ROLE authenticated');
    const actAs = id => db.query("SELECT set_config('request.jwt.claims',$1,true)", [JSON.stringify({sub:id})]);
    await actAs(ids.staff);
    await db.query("SELECT set_my_staff_availability('on_break','Fixture')");
    await actAs(ids.other);
    const transfer = await db.query("SELECT staff_take_over_visit($1,$2,now()-interval '7 minutes',0) AS changed",[visit,ids.staff]);
    assert.equal(transfer.rows[0].changed, true);
    await db.query('RESET ROLE');
    // Seed completion 13 minutes after the real transfer, without a wall-clock wait.
    await db.query("UPDATE appointments SET status='completed',end_time=now()+interval '13 minutes' WHERE id=$1", [visit]);
    const history = await db.query(`SELECT old_data->>'assigned_staff_id' AS giver, new_data->>'assigned_staff_id' AS taker,
      extract(epoch FROM h.created_at-a.start_time)::int AS first_seconds,
      extract(epoch FROM a.end_time-h.created_at)::int AS final_seconds
      FROM staff_actions h JOIN appointments a ON a.id=h.resource_id
      WHERE a.id=$1 AND h.action_type='take_over_visit'`, [visit]);
    assert.deepEqual(history.rows, [{giver:ids.staff,taker:ids.other,first_seconds:420,final_seconds:780}]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  finally { db.release(); }
}

export async function checkReportDuration({page,pool,ids}) {
  const manager = randomUUID();
  await pool.query('INSERT INTO profiles(id) VALUES ($1)', [manager]);
  await pool.query("INSERT INTO user_roles VALUES ($1,'manager')", [manager]);
  const blocked = await page('/performance-report',manager,'UTC');
  await checkReport(blocked,false);
  await blocked.context().close();
  // This synthetic second role already has authorized report reads.
  await pool.query("INSERT INTO user_roles VALUES ($1,'admin')", [manager]);
  await pool.query("UPDATE profiles SET first_name='Fixture',last_name='A' WHERE id=$1",[ids.staff]);
  await pool.query("UPDATE profiles SET first_name='Fixture',last_name='B' WHERE id=$1",[ids.other]);
  await pool.query(`INSERT INTO appointments(status,location_id,service_id,assigned_staff_id,scheduled_time,start_time,end_time)
    SELECT 'completed',$1,$2,$3,started,started,started + make_interval(mins=>duration)
    FROM (VALUES (8,now()-interval '4 days'),(12,now()-interval '3 days')) v(duration,started)`, [ids.site,ids.short,ids.staff]);
  const overnight = randomUUID();
  const clock = await pool.query(`INSERT INTO appointments(id,status,location_id,service_id,assigned_staff_id,scheduled_time,start_time)
    SELECT $1,'in_progress',$2,$3,$4,started,started FROM
    (SELECT date_trunc('day',now()) - interval '2 days' + interval '15 hours' AS started) d
    RETURNING start_time + interval '22 hours' AS close_at`,[overnight,ids.site,ids.short,ids.staff]);
  let report;
  const closeAt = clock.rows[0].close_at;
  // Both observations use the same exclusive cutoff. Each opens the normal
  // report route with its synthetic clock in place before Auth initializes.
  let asOf = new Date(closeAt.getTime()+1);
  async function snapshot() {
    if (report) await report.context().close();
    report = await page('/performance-report',manager,'UTC',undefined,asOf);
    await report.getByRole('tab',{name:'Staff',exact:true}).click();
    await report.getByRole('row').filter({hasText:'Fixture A'}).waitFor();
    return downloadReport(report,'week');
  }
  const checkDuration = async (data, name, id, completed, timed, mean, median) => {
    const metric = data.staff.find(row=>row.staff_id===id);
    assert.equal(metric.appointments_served,completed);
    assert.equal(metric.duration_samples,timed);
    assert.equal(metric.median_elapsed_minutes,median);
    assert.ok(Math.abs(metric.average_service_time-mean) < 1e-9);
    const row = report.getByRole('row').filter({hasText:name});
    assert.deepEqual(await row.getByRole('cell').allTextContents(), [
      String(completed), String(timed), median === null ? '—' : median.toFixed(1), timed ? mean.toFixed(1) : '—', '0',
    ]);
  };
  const open = await snapshot();
  await report.getByRole('heading',{name:'Visits by final assignee'}).waitFor();
  for (const text of ['Timed visits','Median elapsed (min)','Mean elapsed (min)']) {
    await report.getByRole('columnheader',{name:text,exact:true}).waitFor();
  }
  await report.getByText(/final assignee’s row includes the whole visit/).waitFor();
  assert.match(open.staff_duration_definition.population,/Open visits are excluded/);
  assert.match(open.staff_duration_definition.attribution,/whole visit/i);
  assert.match(open.staff_duration_definition.interval,/No upper cutoff/);
  await checkDuration(open,'Fixture A',ids.staff,2,2,10,10);
  await pool.query("UPDATE appointments SET status='completed',end_time=start_time+interval '22 hours' WHERE id=$1",[overnight]);
  const closed = await snapshot();
  await checkDuration(closed,'Fixture A',ids.staff,3,3,1340/3,12);
  await report.getByRole('tab',{name:'Duration chart'}).click();
  const chart = report.locator('.recharts-legend-wrapper');
  await chart.getByText('Median elapsed (min)',{exact:true}).waitFor();
  await chart.getByText('Mean elapsed (min)',{exact:true}).waitFor();
  await seedHandoff(pool,ids);
  asOf = new Date(Date.now()+15*60_000);
  const history = async () => (await pool.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM appointments a) AS visits,
    (SELECT jsonb_agg(to_jsonb(h) ORDER BY h.id) FROM staff_actions h) AS actions`)).rows[0];
  const before = await history();
  const handed = await snapshot();
  await checkDuration(handed,'Fixture A',ids.staff,3,3,1340/3,12);
  await checkDuration(handed,'Fixture B',ids.other,1,1,20,20);
  assert.deepEqual(await history(), before);
  const missing = randomUUID(), zero = randomUUID();
  await pool.query("INSERT INTO profiles(id,first_name) VALUES ($1,'Missing times'),($2,'Zero duration')",[missing,zero]);
  await pool.query(`INSERT INTO appointments(status,location_id,service_id,staff_id,scheduled_time,start_time,end_time) VALUES
    ('completed',$1,$2,$3,now(),NULL,NULL),
    ('completed',$1,$2,$3,now(),now(),now()-interval '1 minute'),
    ('completed',$1,$2,$4,now(),now(),now())`, [ids.site,ids.short,missing,zero]);
  const legacy = await snapshot();
  await checkDuration(legacy,'Missing times',missing,2,0,0,null);
  await checkDuration(legacy,'Zero duration',zero,1,1,0,0);
  console.log('PASS no usable timestamps and measured zero distinguished in the table and export; median 10 before overnight completion and 12 after');
  console.log('PASS report + JSON: open overnight mean 10.0 (2 completed); after 22h close 446.7 (3); 7m + 13m handoff totals 20.0 under B; visit and audit rows preserved');
}
