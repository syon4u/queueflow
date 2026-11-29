import { createClient } from '@supabase/supabase-js';
import { edgeHandler } from '../edge-runtime.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { freePort } from './cluster.mjs';

// The release binary and its migrations are installed together. The child gets
// an explicit environment with no inherited provider, SMTP or hosted credentials.
export async function startAuth({pool, apiUri, origin, secret, smtpPort}) {
  const bin = resolve(process.env.GOTRUE_BIN || '');
  assert.ok(process.env.GOTRUE_BIN, 'Set GOTRUE_BIN to the pinned local Auth binary');
  const port = await freePort();
  const url = 'http://127.0.0.1:' + port;
  const db = new URL(apiUri);
  assert.equal(db.hostname, '127.0.0.1');
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  db.username = 'supabase_auth_admin';
  db.password = randomBytes(32).toString('hex');
  await pool.query(`CREATE ROLE supabase_auth_admin LOGIN PASSWORD '${db.password}';
    ALTER TABLE auth.users SET SCHEMA queue_private;
    ALTER SCHEMA auth OWNER TO supabase_auth_admin;
    ALTER FUNCTION auth.uid() OWNER TO supabase_auth_admin;
    ALTER ROLE supabase_auth_admin SET search_path=auth;
    CREATE TABLE queue_private.fixture_links (seq bigint GENERATED ALWAYS AS IDENTITY, action text, hash text, redirect text);
    CREATE FUNCTION auth.capture_fixture_link(event jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO queue_private.fixture_links(action,hash,redirect)
        VALUES (event #>> '{email_data,email_action_type}', event #>> '{email_data,token_hash}', event #>> '{email_data,redirect_to}');
        RETURN '{}'::jsonb;
      END;
    $$ SECURITY DEFINER SET search_path='';
    REVOKE ALL ON FUNCTION auth.capture_fixture_link(jsonb) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth.capture_fixture_link(jsonb) TO supabase_auth_admin;`);
  if (smtpPort !== undefined) assert.ok(Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort < 65536);
  const mail = smtpPort ? {
    GOTRUE_SMTP_HOST:'127.0.0.1', GOTRUE_SMTP_PORT:String(smtpPort),
    GOTRUE_SMTP_ADMIN_EMAIL:'queueflow@example.invalid', GOTRUE_MAILER_URLPATHS_CONFIRMATION:'/auth/v1/verify',
  } : {
    GOTRUE_HOOK_SEND_EMAIL_ENABLED:'true', GOTRUE_HOOK_SEND_EMAIL_URI:'pg-functions://postgres/auth/capture_fixture_link',
  };
  const proc = spawn(bin, [], {cwd:dirname(bin), env:{
    DATABASE_URL:db.href, DB_NAMESPACE:'auth', GOTRUE_DB_DRIVER:'postgres',
    PORT:String(port), GOTRUE_API_HOST:'127.0.0.1', API_EXTERNAL_URL:origin+'/auth/v1',
    GOTRUE_SITE_URL:origin, GOTRUE_URI_ALLOW_LIST:origin+'/auth,'+origin+'/reset-password',
    GOTRUE_JWT_SECRET:secret, GOTRUE_JWT_AUD:'authenticated', GOTRUE_JWT_ADMIN_ROLES:'service_role',
    GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated', GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',
    GOTRUE_MAILER_AUTOCONFIRM:'false', GOTRUE_SMTP_MAX_FREQUENCY:'0s', ...mail,
  }, stdio:['ignore','pipe','pipe']});
  let problem;
  proc.on('error', e => { problem = e.code; });
  for (const stream of [proc.stdout, proc.stderr]) stream.on('data', chunk => {
    // Output can include request URLs. Report only allowlisted startup diagnostics.
    const message = String(chunk);
    const match = message.match(/(relation|schema|type|function|permission denied for schema) "[a-z0-9_.]+" (?:does not exist|already exists)|must be owner of [a-z ]+ [a-z_]+|permission denied for [a-z ]+ [a-z_]+|SQLSTATE [0-9A-Z]{5}/i);
    if (match) problem = match[0];
  });
  async function close() {
    if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) return;
    const stopped = new Promise(resolve => proc.once('close', resolve));
    proc.kill(); await stopped;
  }
  try {
    for (let i=0; i<100; i++) {
      if (proc.exitCode !== null || !proc.pid) throw Error('Local Auth startup failed: '+(problem ?? proc.exitCode));
      if (await fetch(url+'/health').then(r=>r.ok,()=>false)) break;
      await delay(100);
    }
    assert.ok((await fetch(url+'/health')).ok);
    await pool.query('CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user()');
    return {url,close};
  } catch (e) { await close(); throw e; }
}

export async function checkAuth({page, origin, pool, token}) {
  const email = 'account-'+randomUUID()+'@example.invalid';
  const initial = randomUUID(), replacement = randomUUID();
  const tab = await page('/auth');
  await tab.getByRole('tab',{name:'Sign Up'}).click();
  for (const [field,value] of Object.entries({firstname:'Sample',lastname:'Account',email,password:initial,'confirm-password':initial})) {
    await tab.locator('#signup-'+field).fill(value);
  }
  const result = tab.waitForResponse(r=>r.url().includes('/auth/v1/signup'));
  await tab.getByRole('button',{name:'Create Account',exact:true}).click();
  assert.ok((await result).ok(), 'Disposable account signup');
  await tab.getByRole('status').filter({hasText:/check your email/i}).waitFor();
  const roles = await pool.query('SELECT r.role FROM auth.users u JOIN public.user_roles r ON r.user_id=u.id WHERE u.email=$1',[email]);
  assert.deepEqual(roles.rows,[{role:'customer'}]);
  async function capturedLink(action, path) {
    const {rows:[row]} = await pool.query('SELECT hash,redirect FROM queue_private.fixture_links WHERE action=$1 ORDER BY seq DESC LIMIT 1',[action]);
    assert.ok(row?.hash && row.redirect === origin+path, 'Expected disposable verification link');
    const link = new URL('/auth/v1/verify',origin);
    link.search = new URLSearchParams({token:row.hash,type:action,redirect_to:row.redirect}).toString();
    return link.href;
  }
  async function signIn(password, ok, account=email, destination='/customer') {
    const sign = await page('/auth');
    await sign.locator('#signin-email').fill(account);
    await sign.locator('#signin-password').fill(password);
    const response = sign.waitForResponse(r=>r.url().includes('/auth/v1/token?'));
    await sign.getByRole('button',{name:'Sign In',exact:true}).click();
    assert.equal((await response).ok(),ok);
    if (ok) await sign.waitForURL(origin+destination);
    else await sign.getByRole('alert').first().waitFor();
    if (destination === '/admin') return sign;
    await sign.context().close();
  }
  await signIn(initial,false);
  await tab.goto(await capturedLink('signup','/auth'));
  await tab.waitForURL(origin+'/customer');
  await tab.context().close();
  await signIn(initial,true);
  async function requestRecovery(account=email) {
    const forgot = await page('/auth');
    await forgot.getByRole('button',{name:/Forgot your password/i}).click();
    await forgot.locator('#reset-email').fill(account);
    const response = forgot.waitForResponse(r=>r.url().includes('/auth/v1/recover'));
    await forgot.getByRole('button',{name:'Send Reset Instructions'}).click();
    assert.ok((await response).ok(),'Disposable recovery request');
    await forgot.getByRole('heading',{name:'Check your email'}).waitFor();
    await forgot.context().close();
    return capturedLink('recovery','/reset-password');
  }
  const expired = await requestRecovery();
  await pool.query("UPDATE auth.users SET recovery_sent_at=now()-interval '2 days' WHERE email=$1",[email]);
  const reset = await page('/auth');
  async function invalid(link) {
    await reset.goto(link);
    await reset.getByRole('alert').filter({hasText:/expired or invalid/i}).waitFor();
    assert.equal(await reset.locator('#new-password').count(),0);
  }
  await invalid(expired);
  await reset.getByRole('button',{name:'Request a new link'}).click();
  await reset.getByRole('heading',{name:'Reset your password',exact:true}).waitFor();
  await reset.getByRole('button',{name:'Back to Sign In'}).click();
  await reset.waitForURL(url => !url.searchParams.has('recovery'));
  for (const [language, tab, resetButton, label, back] of [
    ['es','Iniciar sesión','¿Olvidaste tu contraseña?','Correo electrónico','Volver al inicio de sesión'],
    ['ht','Konekte','Ou bliye modpas ou?','Imèl','Retounen pou konekte'],
    ['pt','Entrar','Esqueceu sua senha?','E-mail','Voltar para entrar'],
  ]) {
    await reset.evaluate(lang => localStorage.setItem('i18nextLng',lang),language);
    await reset.reload();
    await reset.getByRole('tab',{name:tab,exact:true}).waitFor();
    await reset.getByRole('button',{name:resetButton}).click();
    await reset.getByRole('textbox',{name:label,exact:true}).waitFor();
    await reset.getByRole('button',{name:back}).click();
    await reset.getByRole('tab',{name:tab,exact:true}).waitFor();
  }
  await reset.evaluate(() => localStorage.setItem('i18nextLng','en'));
  await reset.reload();
  console.log('PASS Spanish, Haitian Creole and Portuguese sign-in and recovery navigation');
  const valid = await requestRecovery();
  await reset.goto(valid);
  await reset.locator('#new-password').fill(replacement);
  await reset.locator('#confirm-password').fill(replacement);
  await reset.getByRole('button',{name:'Update Password'}).click();
  await reset.getByText('Password Updated Successfully',{exact:true}).waitFor();
  await invalid(valid);
  await reset.context().close();
  await signIn(initial,false);
  await signIn(replacement,true);
  assert.equal((await pool.query('SELECT count(*) FROM queue_private.fixture_links')).rows[0].count,'3');
  // Promote only the disposable test identity for this separate admin scenario.
  await pool.query("INSERT INTO user_roles SELECT id,'admin' FROM auth.users WHERE email=$1",[email]);
  const admin = await signIn(replacement,true,email,'/admin');
  const env = new Map([['SUPABASE_URL',origin],['SUPABASE_ANON_KEY',token({role:'anon'})],
    ['SUPABASE_SERVICE_ROLE_KEY',token({role:'service_role'})],['QUEUEFLOW_ACCOUNT_PROVISIONING','enabled']]);
  function localClient(url,key,options) {
    assert.equal(url,origin);
    return createClient(url,key,{...options,auth:{...options?.auth,persistSession:false,autoRefreshToken:false},
      global:{...options?.global,fetch:async(input,init)=>{
        const req = new Request(input,init);
        assert.equal(new URL(req.url).origin,origin);
        return fetch(req,{redirect:'error'});
      }}});
  }
  const handle = edgeHandler('admin-provision-account',env,localClient);
  await admin.route(origin+'/functions/v1/admin-provision-account',async route=>{
    const req=route.request();
    const result=await handle(new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postData()}));
    await route.fulfill({status:result.status,contentType:'application/json',body:await result.text()});
  });
  await admin.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:'Accounts'}).click();
  const invitee = 'provisioned-'+randomUUID()+'@example.invalid';
  for (const expected of [/verification is pending/,/already exists/]) {
    await admin.getByLabel('Email address',{exact:true}).fill(invitee);
    await admin.getByRole('button',{name:'Create account',exact:true}).click();
    await admin.getByRole('status').filter({hasText:expected}).waitFor();
  }
  const provisioned = async()=> (await pool.query(`SELECT r.role,u.email_confirmed_at IS NOT NULL AS confirmed
    FROM auth.users u JOIN user_roles r ON r.user_id=u.id WHERE u.email=$1`,[invitee])).rows;
  assert.deepEqual(await provisioned(),[{role:'customer',confirmed:false}]);
  assert.equal((await pool.query('SELECT count(*) FROM queue_private.fixture_links')).rows[0].count,'3');
  const activate = await page('/auth');
  await activate.goto(await requestRecovery(invitee));
  const chosenPassword = randomUUID();
  await activate.locator('#new-password').fill(chosenPassword);
  await activate.locator('#confirm-password').fill(chosenPassword);
  await activate.getByRole('button',{name:'Update Password'}).click();
  await activate.getByText('Password Updated Successfully',{exact:true}).waitFor();
  assert.deepEqual(await provisioned(),[{role:'customer',confirmed:true}]);
  await signIn(chosenPassword,true,invitee);
  await activate.context().close(); await admin.context().close();
  console.log('PASS real GoTrue admin creation, duplicate, no implicit delivery, customer activation through password recovery');
  console.log('PASS actual local Auth signup, confirmation, customer-only role, recovery, expired and reused links, old/new credentials; zero external delivery');
}
