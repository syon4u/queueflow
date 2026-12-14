import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const fallback = {name:'Document collection',description:'Please bring your collection slip.'};
const text = {
  en:{name:'Pick up a document',description:'Bring your receipt.'},
  es:{name:'Retiro de documentos',description:'Traiga su recibo.'},
  ht:{name:'Ranmase dokiman',description:'Pote resi ou.'},
};

export async function checkServiceTranslations({page,origin,pool,ids}) {
  const company = randomUUID(), office = randomUUID(), otherCompany = randomUUID();
  const editor = randomUUID(), outsider = randomUUID(), power = randomUUID(), service = randomUUID(), shared = randomUUID();
  await pool.query("INSERT INTO locations(id,name,queue_status) VALUES ($1,'Belle Rive','open')",[office]);
  await pool.query("INSERT INTO calendar_private.companies VALUES ($1,'Synthetic A'),($2,'Synthetic B')",[company,otherCompany]);
  await pool.query('INSERT INTO calendar_private.offices(location_id,company_id) VALUES ($1,$2),($3,$4)',[ids.site,company,office,otherCompany]);
  for (const [id,role,tenant] of [[editor,'admin',company],[outsider,'admin',otherCompany],[power,'power_user',company]]) {
    await pool.query('INSERT INTO profiles(id) VALUES ($1)',[id]);
    await pool.query('INSERT INTO user_roles VALUES ($1,$2)',[id,role]);
    await pool.query('INSERT INTO calendar_private.administrators VALUES ($1,$2)',[tenant,id]);
  }
  await pool.query(`INSERT INTO services(id,location_id,name,description,duration) VALUES
    ($1,$2,$3,$4,23),($5,NULL,'Shared fixture','Shared instructions',11)`,[service,ids.site,fallback.name,fallback.description,shared]);

  // Try the same table operations as PostgREST under the actual disposable roles.
  async function as(actor,sql,args=[],restrictServiceEdits=false) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      if (restrictServiceEdits) await db.query('CREATE POLICY fixture_deny_edits ON services AS RESTRICTIVE FOR UPDATE TO authenticated USING(false)');
      await db.query(actor ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
      if (actor) await db.query("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:actor})]);
      return await db.query(sql,args);
    } finally { await db.query('ROLLBACK'); db.release(); }
  }
  const insert = "INSERT INTO service_translations(service_id,location_id,language,name) VALUES ($1,$2,'en','Fixture')";
  for (const actor of [null,ids.staff,power,outsider]) {
    await assert.rejects(as(actor,insert,[service,ids.site]),/permission denied|row-level security/);
  }
  await assert.rejects(as(editor,insert,[shared,ids.site]),/row-level security/);
  await assert.rejects(as(outsider,insert,[service,office]),/row-level security/);
  await assert.rejects(as(editor,insert,[service,ids.site],true),/row-level security/);
  const admin = await page('/power-user',editor);
  async function editorRegion() {
    await admin.getByRole('button',{name:/Locations & Services/}).first().click();
    await admin.getByRole('tab',{name:'Services',exact:true}).click();
    await admin.getByRole('row').filter({hasText:'Shared fixture'}).getByRole('cell',{name:/Available at all locations/}).waitFor();
    const serviceRow = admin.getByRole('row').filter({hasText:fallback.name});
    await serviceRow.getByRole('cell',{name:'Synthetic Office',exact:true}).waitFor();
    await serviceRow.getByRole('button',{name:'Edit',exact:true}).click();
    return admin.getByRole('region',{name:'Visitor translations'});
  }
  let region = await editorRegion();
  const select = language => region.getByLabel('Visitor language').selectOption(language);
  const persist = async (lang,copy) => {
    await select(lang);
    await region.getByLabel('Translated service name').fill(copy.name);
    await region.getByLabel('Translated description or instructions').fill(copy.description);
    await region.getByRole('button',{name:'Save translation'}).click();
    await region.getByRole('status').filter({hasText:'Saved visitor text'}).waitFor();
    const {rows} = await pool.query('SELECT name,description FROM service_translations WHERE service_id=$1 AND language=$2',[service,lang]);
    assert.deepEqual(rows,[copy]);
  };
  for (const [lang,copy] of Object.entries(text)) await persist(lang,copy);
  await admin.reload();
  region = await editorRegion();
  await select('ht');
  assert.equal(await region.getByLabel('Translated service name').inputValue(),text.ht.name);
  await region.getByLabel('Translated service name').fill('Stale draft');
  await pool.query("UPDATE service_translations SET description=description WHERE service_id=$1 AND language='ht'",[service]);
  await region.getByRole('button',{name:'Save translation'}).click();
  await region.getByRole('alert').waitFor();
  assert.equal(await region.getByRole('status').innerText(),'');
  await region.getByRole('button',{name:'Reload'}).click();
  await admin.waitForFunction(expected=>[...document.querySelectorAll('input')].some(input=>input.value===expected),text.ht.name);
  const denied = await as(outsider,"UPDATE service_translations SET name='Wrong office' WHERE service_id=$1 RETURNING name",[service]);
  assert.equal(denied.rowCount,0);
  assert.equal((await as(power,'DELETE FROM service_translations WHERE service_id=$1',[service])).rowCount,0);

  const tab = await page('/');
  const locale = async lang => {
    await tab.evaluate(value=>localStorage.setItem('i18nextLng',value),lang);
    await tab.goto(origin+'/customer');
    await tab.locator('#service').waitFor();
    await tab.waitForFunction(l=>document.documentElement.lang===l,lang);
  };
  let booked, walk;
  for (const lang of ['en','es','ht','pt']) {
    const copy = text[lang] ?? fallback;
    const path = lang==='en' ? '../../src/i18n/locales/en/public.json' : '../../src/i18n/locales/'+lang+'.json';
    const catalog = JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
    const labels = lang==='en' ? catalog : catalog.public;
    await locale(lang);
    await tab.locator('#service').click();
    await tab.getByRole('option',{name:new RegExp(copy.name)}).click();
    await tab.getByText(copy.description,{exact:true}).waitFor();
    await tab.locator('#location').click();
    await tab.getByRole('option',{name:'Synthetic Office'}).click();
    if (lang==='en') {
      await tab.locator('#firstName').fill('Ana');
      await tab.locator('#lastName').fill('Armand');
      await tab.locator('#phone').fill('2025550136');
      await tab.locator('#preferredDate').fill('2099-08-04');
      await tab.locator('#preferredTime').fill('10:00');
      const receipt=tab.waitForResponse(r=>r.url().endsWith('/rpc/public_create_appointment_once'));
      await tab.getByRole('button',{name:labels.booking.submit}).click();
      booked=await (await receipt).json();
      assert.equal(booked.service_id,service);
      await tab.getByRole('dialog').getByText(booked.confirmation_code,{exact:true}).waitFor();
      await tab.goto(origin+'/check-in');
      await tab.locator('#confirmation-code').fill(booked.confirmation_code);
      await tab.getByRole('button',{name:'Find Appointment'}).click();
      await tab.getByText(copy.name,{exact:true}).waitFor();
      await tab.getByRole('button',{name:'Check Me In'}).click();
      await tab.getByText("You're checked in!",{exact:true}).waitFor();
    }
    await tab.goto(origin+'/kiosk');
    await tab.getByRole('button',{name:/Synthetic Office/}).click();
    const choice = tab.getByRole('button',{name:new RegExp(copy.name)});
    await choice.getByText(copy.description,{exact:true}).waitFor();
    if (lang==='en') {
      await choice.click();
      await tab.locator('#firstName').fill('Luc');
      await tab.locator('#lastName').fill('Moreau');
      await tab.locator('#phone').fill('2025550183');
      const receipt=tab.waitForResponse(r=>r.url().endsWith('/rpc/public_create_appointment_once'));
      await tab.getByRole('button',{name:labels.kiosk.customer.generateTicket}).click();
      walk=await (await receipt).json();
      assert.equal(walk.service_id,service);
      assert.equal(walk.position,2);
      assert.equal(walk.estimated_wait_minutes,23);
      await tab.getByText(copy.name,{exact:true}).waitFor();
      await tab.getByText(copy.description,{exact:true}).waitFor();
    }
    await tab.goto(origin+'/status');
    await tab.locator('#confirmation').fill(walk.confirmation_code);
    await tab.locator('#confirmation').press('Enter');
    await tab.getByText(copy.name,{exact:true}).waitFor();
    await tab.getByText(copy.description,{exact:true}).waitFor();
    await tab.getByText('Luc Moreau',{exact:true}).waitFor();
    await tab.getByText('Synthetic Office',{exact:true}).waitFor();
    await tab.getByRole('status').filter({hasText:labels.status.queueAnnouncement.replace('{{position}}','2').replace('{{minutes}}','23')}).waitFor();
    await tab.goto(origin+'/appointment-lookup');
    await tab.locator('#confirmation').fill(booked.confirmation_code);
    await tab.locator('#confirmation').press('Enter');
    await tab.getByText(copy.name,{exact:true}).waitFor();
    await tab.getByText(copy.description,{exact:true}).waitFor();
    await tab.goto(origin+'/virtual-queue');
    await tab.locator('#location').click();
    await tab.getByRole('option',{name:'Synthetic Office'}).click();
    await tab.locator('#service').click();
    await tab.getByRole('option',{name:copy.name,exact:true}).click();
    await tab.getByText(copy.description,{exact:true}).waitFor();
    await tab.goto(origin+'/mobile-queue?appointment='+walk.appointment_id);
    await tab.getByText(copy.name,{exact:true}).waitFor();
    await tab.getByText(copy.description,{exact:true}).waitFor();
    await tab.goto(origin+'/digital-signage?location='+ids.site);
    await tab.getByText('#'+walk.ticket_number,{exact:true}).waitFor();
    await tab.getByText('#'+booked.ticket_number,{exact:true}).waitFor();
    await tab.getByText(copy.name,{exact:true}).first().waitFor();
    assert.equal(await tab.getByText(copy.name,{exact:true}).count(),2);
    assert.equal(await tab.getByText(copy.description,{exact:true}).count(),0);
    console.log('PASS visitor service label and instructions, office, receipt and rank/wait across portals',lang);
  }
  // Remove only the description. The approved label stays and the saved description returns.
  await region.getByLabel('Translated description or instructions').fill('');
  await region.getByRole('button',{name:'Save translation'}).click();
  await region.getByRole('status').filter({hasText:'Saved visitor text'}).waitFor();
  await locale('ht');
  await tab.locator('#service').click();
  await tab.getByRole('option',{name:new RegExp(text.ht.name)}).click();
  await tab.getByText(fallback.description,{exact:true}).waitFor();

  const {rows} = await pool.query('SELECT id,service_id,status FROM appointments ORDER BY check_in_time,id');
  assert.deepEqual(rows, [booked,walk].map(a=>({id:a.appointment_id,service_id:service,status:'checked_in'})));
  const staff = await page('/staff',ids.staff);
  await staff.getByRole('button',{name:'Call Next Customer'}).click();
  await staff.getByRole('button',{name:'Mark Served'}).waitFor();
  await tab.goto(origin+'/digital-signage?location='+ids.site);
  const ht = JSON.parse(await readFile(new URL('../../src/i18n/locales/ht.json',import.meta.url),'utf8'));
  await tab.getByRole('button',{name:ht.public.signage.compact}).click();
  await tab.getByText('#'+booked.ticket_number,{exact:true}).waitFor();
  await tab.getByText(text.ht.name,{exact:true}).first().waitFor();
  console.log('PASS compact signage displayed the original ticket and translated service after the staff call');
  await region.getByLabel('Translated service name').fill('');
  await region.getByRole('button',{name:'Save translation'}).click();
  await region.getByRole('status').filter({hasText:'Saved visitor text'}).waitFor();
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM service_translations WHERE service_id=$1 AND language='ht'",[service])).rows[0].n,0);
  await tab.reload();
  await tab.getByText(fallback.name,{exact:true}).first().waitFor();
  console.log('PASS clearing both fields restored the saved service without changing the ticket');
  console.log('PASS organization-entered content persisted, unassigned editors denied, global services protected and per-field fallback verified');

  // No office may be silently chosen for a shared service. A different editor
  // moving that service while this dialog is open must win over the stale draft.
  await admin.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  await admin.getByRole('row').filter({hasText:'Shared fixture'}).getByRole('button',{name:'Edit',exact:true}).click();
  const dialog = admin.getByRole('dialog');
  const picker = dialog.getByLabel('Location',{exact:true});
  assert.equal(await picker.inputValue(),'');
  assert.match(await picker.locator('option:checked').innerText(),/Available at all locations/);
  const update = dialog.getByRole('button',{name:'Update',exact:true});
  assert.ok(await update.isDisabled());
  await picker.selectOption(ids.site);
  assert.equal(await dialog.getByRole('region',{name:'Visitor translations'}).count(),0);
  await pool.query('UPDATE services SET location_id=$1 WHERE id=$2',[office,shared]);
  await update.click();
  await admin.getByText(/Failed to update service/).first().waitFor();
  assert.equal((await pool.query('SELECT location_id FROM services WHERE id=$1',[shared])).rows[0].location_id,office);
  console.log('PASS explicit shared-service scope, stale move denied and concurrent assignment preserved');
}
