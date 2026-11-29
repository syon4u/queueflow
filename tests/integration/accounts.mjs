import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { edgeHandler } from '../edge-runtime.mjs';

export async function checkAccounts({ tab, origin, api, pool, actor, staffId, token }) {
  const fn = 'admin-provision-account';
  const serviceKey = randomUUID(), anonKey = randomUUID();
  const env = new Map([['SUPABASE_URL',origin], ['SUPABASE_ANON_KEY',anonKey],
    ['SUPABASE_SERVICE_ROLE_KEY',serviceKey], ['QUEUEFLOW_ACCOUNT_PROVISIONING','enabled']]);
  const email = 'new-account@example.invalid';
  const employeeTokens = new Map([actor,staffId].map(id => [token({role:'authenticated',sub:id}),id]));
  let authWrites = 0;
  const localFetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    assert.equal(url.origin, origin);
    const bearer = req.headers.get('authorization')?.replace(/^Bearer /,'');
    if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
      const id = employeeTokens.get(bearer);
      return id ? Response.json({id, aud:'authenticated'}) : Response.json({msg:'Unauthorized'}, {status:401});
    }
    if (url.pathname === '/rest/v1/rpc/current_account_roles' && req.method === 'POST') {
      assert.ok(employeeTokens.has(bearer));
      return fetch(api + '/rpc/current_account_roles', {method:'POST',headers:req.headers,body:await req.text()});
    }
    assert.equal(url.pathname,'/auth/v1/admin/users');
    assert.equal(req.method,'POST');
    assert.equal(bearer, serviceKey);
    const data = await req.json();
    assert.deepEqual(data,{email,email_confirm:false,app_metadata:{provisioned_by:actor}});
    ++authWrites;
    const id = randomUUID();
    const saved = await pool.query("INSERT INTO auth.users(id,email,raw_user_meta_data,raw_app_meta_data) VALUES ($1,$2,'{}',$3) ON CONFLICT (email) DO NOTHING RETURNING id",[id,email,data.app_metadata]);
    if (!saved.rowCount) return Response.json({code:422,error_code:'email_exists',msg:'Duplicate'}, {status:422,headers:{'x-supabase-api-version':'2024-01-01'}});
    return Response.json({id,email,aud:'authenticated',app_metadata:data.app_metadata,user_metadata:{}});
  };
  const makeClient = (url, key, options) => createClient(url,key,{...options,
    global:{...options.global,fetch:localFetch},auth:{...options.auth,persistSession:false,autoRefreshToken:false}});
  const handle = edgeHandler(fn,env,makeClient);
  const request = (id, body) => handle(new Request(origin+'/functions/v1/'+fn,{method:'POST',headers:
    {authorization:'Bearer '+token({role:'authenticated',sub:id}), 'content-type':'application/json'}, body:JSON.stringify(body)}));
  assert.equal((await request(staffId,{email})).status,403);
  assert.equal((await request(actor,{email,role:'staff'})).status,400);
  env.delete('QUEUEFLOW_ACCOUNT_PROVISIONING');
  assert.equal((await request(actor,{email})).status,503);
  env.set('QUEUEFLOW_ACCOUNT_PROVISIONING','enabled');
  assert.equal(authWrites,0);
  await tab.route('**/functions/v1/'+fn, async route => {
    const req = route.request();
    assert.equal(req.url(),origin+'/functions/v1/'+fn);
    const response = await handle(new Request(req.url(),{method:req.method(),headers:req.headers(),body:req.postData()}));
    await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  await tab.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:'Accounts',exact:true}).click();
  await tab.getByLabel('Email address',{exact:true}).fill(email);
  await tab.getByRole('button',{name:'Create account',exact:true}).press('Enter');
  await tab.getByRole('status').filter({hasText:'Account created. Email verification is pending.'}).waitFor();
  await tab.getByLabel('Email address',{exact:true}).fill(email.toUpperCase());
  await tab.getByRole('button',{name:'Create account',exact:true}).press('Enter');
  await tab.getByRole('status').filter({hasText:'An account with this email already exists.'}).waitFor();
  const saved = await pool.query('SELECT a.email_confirmed_at, a.raw_app_meta_data, p.email,r.role FROM auth.users a JOIN profiles p ON p.id=a.id JOIN user_roles r ON r.user_id=a.id WHERE a.email=$1',[email]);
  assert.deepEqual(saved.rows,[{email_confirmed_at:null,raw_app_meta_data:{provisioned_by:actor},email,role:'customer'}]);
  assert.equal(authWrites,2);
  console.log('PASS admin-only unconfirmed Auth provisioning via real SDK and Edge handler, database signup trigger and duplicate email, no delivery transport');
}
