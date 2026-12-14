import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scan } from './accessibility.mjs';

export async function checkStaffFilters({page, pool, ids}) {
  const east = randomUUID(), eastService = randomUUID();
  // Three walk-ins plus the reserved appointment slot.
  await pool.query('UPDATE locations SET max_capacity=4 WHERE id=$1', [ids.site]);
  await pool.query("INSERT INTO locations VALUES ($1,'East Office','Test Lane','open',3,1,0)", [east]);
  await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'East Review',$2,19)", [eastService,east]);
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)', [ids.staff,east]);
  async function arrive(name, phone, service, site = ids.site) {
    const created = await pool.query(
      "SELECT public_create_appointment_once($1,$2,'Fixture',$3,p_service_id=>$4,p_location_id=>$5,p_check_in=>true) AS ticket",
      [randomUUID(),name,phone,service,site]);
    return created.rows[0].ticket;
  }
  const first = await arrive('First','2025550110',ids.long);
  const second = await arrive('André','2025550111',ids.short);
  await arrive('Other','2025550112',eastService,east);
  const staff = await page('/staff',ids.staff,'UTC',{width:320,height:740});
  const search = staff.getByRole('searchbox',{name:'Name, ticket or service'});
  const status = staff.getByRole('combobox',{name:'Status',exact:true});
  const office = staff.getByLabel('Queue office',{exact:true});
  const call = staff.getByRole('button',{name:'Call Next Customer',exact:true});
  const reset = staff.getByRole('button',{name:'Clear filters',exact:true});
  const row = name => staff.getByRole('row').filter({hasText:name+' Fixture'});
  const count = (shown,total) => staff.getByRole('status').filter({hasText:'Showing '+shown+' of '+total}).waitFor();
  async function reflow() {
    assert.ok(await staff.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth+1));
  }

  await count(3,3);
  await row('Other').getByText('East Office').waitFor();
  for (const hidden of ['2025550111',second.appointment_id]) {
    await search.fill(hidden);
    await count(0,3);
  }
  await search.fill('   AnDre  ');
  await count(1,3);
  await row('André').getByText('#2',{exact:true}).waitFor();
  await row('André').getByText('37 min',{exact:true}).waitFor();
  assert.ok(await call.isDisabled());
  await staff.getByRole('status').filter({hasText:'Clear filters to call the next customer'}).waitFor();
  await search.fill('#'+second.ticket_number.toLowerCase());
  await row('André').getByText('#'+second.ticket_number,{exact:true}).waitFor();
  await status.selectOption('serving');
  await count(0,3);
  await staff.getByText('No matching customers',{exact:true}).waitFor();
  await reflow();
  await scan(staff,'staff filtered queue, no matches');
  await reset.press('Enter');
  assert.ok(await search.evaluate(input => document.activeElement === input));
  await count(3,3);
  await search.fill('East Review');
  await count(1,3);
  await office.selectOption(ids.site);
  await count(2,2);
  assert.equal(await search.inputValue(),'');
  assert.equal(await row('Other').count(),0);
  await search.fill('short visit');
  await count(1,2);
  await arrive('New','2025550113',ids.long);
  await count(1,3);
  assert.ok(await call.isDisabled());
  await search.press('Escape');
  await count(3,3);
  await call.press('Enter');
  const serving = staff.getByRole('region',{name:'Now Serving',exact:true});
  await serving.getByText('#'+first.ticket_number,{exact:true}).waitFor();
  await serving.getByText('Synthetic Office',{exact:true}).waitFor();
  const metric = label => staff.locator('dl > div').filter({has:staff.getByText(label,{exact:true})}).locator('dd > span').first();
  assert.equal(await metric('Now Serving').innerText(),'1');
  assert.equal(await metric('Waiting').innerText(),'2');
  await status.selectOption('waiting');
  await count(2,3);
  assert.equal(await row('First').count(),0);
  await reflow();
  await scan(staff,'staff filtered queue with active visit');
  await serving.getByRole('button',{name:'Mark Served'}).press('Enter');
  await count(2,2);
  await row('André').getByText('#1',{exact:true}).waitFor();
  await row('André').getByRole('cell').nth(4).filter({hasText:/^0 min$/}).waitFor();
  assert.ok(await call.isDisabled());
  assert.deepEqual((await pool.query('SELECT action_type,resource_id FROM staff_actions ORDER BY created_at')).rows,[
    {action_type:'call_customer',resource_id:first.appointment_id},
    {action_type:'mark_served',resource_id:first.appointment_id},
  ]);
  await reset.click();
  assert.ok(await call.isEnabled());
  await staff.context().close();
  console.log('PASS staff local name, ticket, service and status filters, live counts, office reset, protected call order, assigned visit and 37→0 min wait');
}
