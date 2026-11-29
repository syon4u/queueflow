import assert from 'node:assert/strict';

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

export async function checkReport(tab, canRead) {
  await tab.getByRole('button',{name:'Yesterday', exact:true}).press('Enter');
  assert.equal(await tab.getByRole('button',{name:'Yesterday'}).getAttribute('aria-pressed'),'true');
  if (canRead) {
    await tab.getByRole('tabpanel').getByText('13.6 min',{exact:true}).waitFor();
    for (const total of ['1100','1101','1']) await tab.getByRole('tabpanel').getByText(total,{exact:true}).waitFor();
  } else {
    await tab.getByRole('status').filter({hasText:'No appointments are visible to your account for this period.'}).waitFor();
  }
  const downloaded = tab.waitForEvent('download');
  await tab.getByRole('button',{name:'Export Report'}).press('Enter');
  const file = await downloaded;
  assert.match(file.suggestedFilename(), /^performance-report-yesterday-.*\.json$/);
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const report = JSON.parse(Buffer.concat(chunks).toString());
  if (canRead) {
    assert.equal(report.daily.length,1);
    assert.equal(report.daily[0].appointments,1100);
    assert.equal(report.daily[0].completed,1101);
    assert.equal(report.daily[0].no_shows,1);
    assert.equal(report.staff.length,1);
    assert.equal(report.staff[0].appointments_served,1101);
    assert.equal(report.staff[0].average_service_time,5);
    assert.deepEqual(report.services.map(row=>[row.service_name,row.wait_samples,row.average_wait_time]),
      [['Long Review',1000,10],['Short Visit',100,50]]);
    await tab.getByRole('tab',{name:'Services',exact:true}).click();
    await tab.getByRole('row').filter({hasText:'Long Review'}).getByRole('cell',{name:'1000',exact:true}).waitFor();
  } else {
    assert.deepEqual(report,{daily:[], staff:[], services:[]});
  }
  console.log('PASS report UI and downloaded snapshot',canRead ? '1,100 appointments, 1,101 completions, one no-show and 13.6-minute weighted wait' : 'manager restricted to RLS-visible rows');
}
