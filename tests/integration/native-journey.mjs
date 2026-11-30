import { checkPersonalTicketAndShift } from './personal-ticket.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

async function until(check, message, timeout = 15000) {
  const deadline = Date.now()+timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error(message);
}

async function confirmedAccount({page, origin, inbox, pool}, assignment) {
  const email = randomUUID()+'@example.invalid', password = randomUUID();
  const signup = await page('/auth');
  await signup.getByRole('tab',{name:'Sign Up'}).click();
  for (const [field,value] of Object.entries({firstname:'Native',lastname:'Fixture',email,password,'confirm-password':password})) {
    await signup.locator('#signup-'+field).fill(value);
  }
  await signup.getByRole('button',{name:'Create Account',exact:true}).click();
  await signup.getByRole('status').filter({hasText:/check your email/i}).waitFor();
  const mail = await until(async () => {
    const messages = await (await fetch(inbox+'/api/v1/messages')).json();
    return messages.messages.find(m => m.To.length===1 && m.To[0].Address===email);
  },'Confirmation did not reach the loopback SMTP inbox');
  const body = await (await fetch(inbox+'/api/v1/message/'+encodeURIComponent(mail.ID))).json();
  const href = body.HTML.match(/href="([^"]+)"/)?.[1];
  assert.ok(href, 'Expected confirmation link');
  const link = new URL(href.replaceAll('&amp;','&'));
  assert.ok(link.origin===origin && link.pathname==='/auth/v1/verify' && link.searchParams.get('type')==='signup','Unexpected confirmation target');
  const verified = await fetch(link,{redirect:'manual'});
  assert.equal(verified.status,303);
  await signup.context().close();
  const {rows:[user]} = await pool.query('SELECT id,email_confirmed_at FROM auth.users WHERE email=$1',[email]);
  assert.ok(user.email_confirmed_at);
  if (assignment === 'staff') {
    // This journey uses an ordinary clerk. The historical appointment RLS
    // resolves one role, so adding staff to a customer would test a mixed role.
    const assigned = await pool.query("UPDATE user_roles SET role='staff' WHERE user_id=$1 AND role='customer'", [user.id]);
    assert.equal(assigned.rowCount, 1, 'Expected the disposable signup assignment');
  }
  if (assignment === 'mixed') {
    await pool.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'staff')",[user.id]);
  }
  const tab = await page('/auth');
  await tab.locator('#signin-email').fill(email);
  await tab.locator('#signin-password').fill(password);
  const signedIn = tab.waitForResponse(r=>r.url().includes('/auth/v1/token?grant_type=password'));
  await tab.getByRole('button',{name:'Sign In',exact:true}).click();
  assert.ok((await signedIn).ok());
  await tab.waitForURL(url => url.origin===origin && url.pathname!=='/auth');
  if (assignment === 'staff') {
    await tab.goto(origin+'/staff');
    await tab.getByRole('button',{name:'Call Next Customer'}).waitFor();
    const role = await tab.evaluate(async () => {
      const {supabase} = await import('/src/integrations/supabase/client.ts');
      const result = await supabase.rpc('get_current_user_role');
      return result.error ? null : result.data;
    });
    assert.equal(role,'staff','Historical appointment RLS must resolve the fixture as staff');
  }
  return {tab, id:user.id};
}

async function watch(tab, actor) {
  await tab.evaluate(async actor => {
    const {supabase,prepareRealtimeSession} = await import('/src/integrations/supabase/client.ts');
    await prepareRealtimeSession();
    const session=(await supabase.auth.getSession()).data.session;
    if (session?.user.id!==actor || supabase.realtime.accessTokenValue!==session.access_token) {
      throw Error('Expected signed-in identity before native channel join');
    }
    window.nativeRevisionEvents=[];
    const channel = supabase.channel('native-authorization')
      .on('postgres_changes',{schema:'public',table:'queue_revisions',event:'*'}, event => {
        window.nativeRevisionEvents.push({site:event.new.location_id, revision:event.new.revision, type:event.eventType, keys:Object.keys(event.new).sort(), oldKeys:Object.keys(event.old ?? {})});
      });
    await new Promise((done,fail) => {
      const timeout = setTimeout(() => fail(Error('Native subscription acknowledgement timed out')), 25000);
      channel.subscribe((status,error) => {
        if (status==='SUBSCRIBED') {
          clearTimeout(timeout);
          done();
        } else if (['TIMED_OUT','CHANNEL_ERROR','CLOSED'].includes(status)) {
          clearTimeout(timeout);
          const reason = error?.message?.match(/eperm|Unauthorized|TenantNotFound|InvalidJWTToken|ReplicationSlotBeingUsed/)?.[0];
          fail(Error('Native subscription '+status+' ('+(reason ?? 'see subscriber and slot checks')+')'));
        }
      });
    });
  }, actor);
}

export async function checkNativeJourney(args) {
  const {page, origin, pool, ids, inbox}=args;
  const staff=await confirmedAccount(args,'staff');
  await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[staff.id,ids.site]);
  const visitor=await confirmedAccount(args,'customer');
  const messages = await (await fetch(inbox+'/api/v1/messages')).json();
  assert.equal(messages.total,2);
  console.log('PASS two SMTP confirmations in Mailpit and two password sign-ins through the application');
  // The control tightens visibility in this disposable database. A later visible
  // commit on the same subscription is the delivery barrier for the denied one.
  const policy = await pool.query("SELECT format('CREATE POLICY native_control ON public.queue_revisions AS RESTRICTIVE FOR SELECT TO authenticated USING (location_id <> %L::uuid OR auth.uid() = %L::uuid)', $1::uuid,$2::uuid) AS sql",[ids.site,staff.id]);
  await pool.query(policy.rows[0].sql);
  const mixed=await confirmedAccount(args,'mixed');
  await checkPersonalTicketAndShift({mixed:mixed.tab,staff:staff.tab,staffId:staff.id,origin,pool,ids});
  await mixed.tab.context().close();
  // Validate the policy against the same browser identities before measuring delivery.
  for (const [actor,expected] of [[staff,true],[visitor,false]]) {
    const visible=await actor.tab.evaluate(async site=>{
      const {supabase}=await import('/src/integrations/supabase/client.ts');
      const {data,error}=await supabase.from('queue_revisions').select('revision').eq('location_id',site);
      if (error) throw Error('Native policy control read failed');
      return data.length===1;
    },ids.site);
    assert.equal(visible,expected,'Expected caller-specific revision visibility via PostgREST');
  }
  const other = randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Second Office','Other Lane','open',10,1,0)",[other]);
  await Promise.all([watch(staff.tab,staff.id),watch(visitor.tab,visitor.id)]);
  const refreshed = await staff.tab.evaluate(async () => {
    const {supabase} = await import('/src/integrations/supabase/client.ts');
    const before=(await supabase.auth.getSession()).data.session;
    const {data,error}=await supabase.auth.refreshSession();
    if (error || !data.session) return null;
    const read=await supabase.auth.getUser();
    return {rotated:data.session.refresh_token!==before.refresh_token && data.session.access_token!==before.access_token,
      id:read.data.user?.id, iat:JSON.parse(atob(data.session.access_token.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).iat};
  });
  assert.ok(refreshed?.rotated && refreshed.id===staff.id, 'Auth must rotate and validate the real session');
  console.log('PASS real GoTrue refresh rotated tokens and the Auth user endpoint validated the signed-in identity');
  await until(async () => {
    const {rows:[row]}=await pool.query(`SELECT EXISTS(SELECT 1 FROM realtime.subscription WHERE entity='public.queue_revisions'::regclass
      AND claims->>'sub'=$1 AND (claims->>'iat')::bigint=$2) AS refreshed,
      EXISTS(SELECT 1 FROM realtime.subscription WHERE claims->>'sub'=$3) AS visitor,
      EXISTS(SELECT 1 FROM pg_replication_slots WHERE active AND plugin='wal2json') AS decoding`,[staff.id,refreshed.iat,visitor.id]);
    return row.refreshed && row.visitor && row.decoding;
  },'Expected refreshed subscriber claims and an active native wal2json slot',25000);
  console.log('PASS native Realtime registered the refreshed GoTrue identity and active PostgreSQL 15 decoding slot');
  const board=await page('/digital-signage?location='+ids.site);
  await board.getByText('Synthetic Office',{exact:true}).first().waitFor();
  await until(async ()=>(await pool.query("SELECT EXISTS(SELECT 1 FROM realtime.subscription WHERE entity='public.queue_revisions'::regclass AND claims->>'role'='anon') AS ok")).rows[0].ok,'Anonymous signage channel did not join');
  let fallback=0;
  for (const tab of [staff.tab,board]) tab.on('request', req=>{if (req.url().endsWith('/rpc/queue_revision_token')) fallback++;});
  const kiosk=await page('/kiosk');
  await kiosk.getByRole('button',{name:/Synthetic Office/}).click();
  await kiosk.getByRole('button',{name:/Short Visit/}).click();
  await kiosk.locator('#firstName').fill('Native');
  await kiosk.locator('#lastName').fill('Arrival');
  await kiosk.locator('#phone').fill('2025550177');
  const receipt=kiosk.waitForResponse(r=>r.url().endsWith('/rpc/public_create_appointment_once'));
  const joinAt=Date.now();
  await kiosk.getByRole('button',{name:'Generate Ticket'}).click();
  const walk=await (await receipt).json();
  const ticket=board.getByText('#'+walk.ticket_number,{exact:true});
  const row=staff.tab.getByRole('row').filter({hasText:'Native Arrival'});
  async function elapsed(label,at,render) {
    await render;
    const ms=Date.now()-at;
    console.log('NATIVE',label,ms+'ms');
    assert.ok(ms<2000,label+' exceeded the connected target');
  }
  await Promise.all([elapsed('join to staff',joinAt,row.waitFor()),elapsed('join to signage',joinAt,ticket.waitFor())]);
  // Separate committed transaction after the kiosk join on the same WAL stream.
  await pool.query('INSERT INTO queue_revisions VALUES ($1,1)',[other]);
  for (const {tab} of [staff,visitor]) await tab.waitForFunction(id=>window.nativeRevisionEvents.some(e=>e.site===id),other);
  const events=async tab=>tab.evaluate(()=>window.nativeRevisionEvents);
  const staffEvents=await events(staff.tab), customerEvents=await events(visitor.tab);
  assert.ok(staffEvents.some(e=>e.site===ids.site));
  const unexpected=customerEvents.filter(e=>e.site===ids.site).map(e=>[e.type,e.revision]);
  assert.deepEqual(unexpected,[],'Hidden office revision types and counters observed by visitor');
  for (const event of [...staffEvents,...customerEvents]) {
    assert.deepEqual(event.keys,['location_id','revision']);
    assert.ok(event.oldKeys.every(k=>k==='location_id' || k==='revision'));
  }
  const status=await page('/status');
  await status.locator('#confirmation').fill(walk.confirmation_code);
  await status.getByRole('button',{name:'Find My Status'}).click();
  await status.getByText('#1',{exact:true}).waitFor();
  status.on('request',req=>{if(req.url().endsWith('/rpc/queue_revision_token')) fallback++;});
  const calling=staff.tab.waitForResponse(r=>r.url().endsWith('/rpc/staff_queue_transition'));
  await staff.tab.getByRole('button',{name:'Call Next Customer'}).click();
  assert.ok((await calling).ok(),'Expected the on-shift clerk to call the waiting ticket');
  const serve=staff.tab.getByRole('button',{name:'Mark Served'});
  await serve.waitFor();
  const results=status.getByRole('region',{name:'Queue status results'});
  await results.getByText('Being Served',{exact:true}).waitFor();
  const servedAt=Date.now();
  await serve.click();
  await Promise.all([elapsed('serve to staff',servedAt,row.waitFor({state:'detached'})),
    elapsed('serve to signage',servedAt,ticket.waitFor({state:'detached'})),
    elapsed('serve to remote status',servedAt,results.getByText('Service Completed',{exact:true}).waitFor())]);
  // The same denied subscription must also suppress the service updates. A
  // later visible update proves its stream advanced beyond the completed call.
  await pool.query('UPDATE queue_revisions SET revision=revision+1 WHERE location_id=$1',[other]);
  for (const {tab} of [staff,visitor]) await tab.waitForFunction(id=>window.nativeRevisionEvents.some(e=>e.site===id && e.revision===2),other);
  assert.equal((await events(visitor.tab)).some(e=>e.site===ids.site),false);
  assert.equal(fallback,0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM appointments WHERE status='completed'")).rows[0].n,1);
  console.log('PASS committed native WAL delivery, caller-specific RLS suppression and later visible barrier, revision-only payloads and zero fallback probes');
}
