// Run actual edge entrypoints with an in-process Deno.serve adapter, synthetic
// Auth/REST responses, and no network implementation or provider credentials.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const sdk = createRequire(new URL('./integration/package.json', import.meta.url))('twilio');
const root = fileURLToPath(new URL('../supabase/functions/', import.meta.url));
function runtime(fn, roles = ['staff'], live = false) {
  let handler, sends = 0, calls = 0, transport;
  const token = randomUUID();
  const env = new Map([['SUPABASE_URL', live ? 'https://' + 'diadwozorwkzhexhjfgb' + '.supabase.co' : 'http://127.0.0.1:54321'],
    ['SUPABASE_ANON_KEY', randomUUID()], ['QUEUEFLOW_DELIVERY_MODE','live'],
    ['SUPABASE_SERVICE_ROLE_KEY', randomUUID()], ['TWILIO_AUTH_TOKEN', randomUUID()], ['QUEUEFLOW_INBOUND_SMS','enabled'],
    ['RESEND_API_KEY',randomUUID()], ['QUEUEFLOW_EMAIL_FROM','fixture@example.invalid']]);
  function createClient(url, key, options) {
    ++calls;
    if (fn === 'sms-webhook') {
      assert.equal(key, env.get('SUPABASE_SERVICE_ROLE_KEY'));
      return {rpc: async (name, args) => {
        assert.equal(name, 'process_verified_sms'); assert.equal(args.p_body, 'R');
        return { data:'Sample & reply' };
      }};
    }
    assert.equal(key, env.get('SUPABASE_ANON_KEY'));
    assert.equal(options.global.headers.Authorization, 'Bearer ' + token);
    return {
      auth: {getUser: async supplied => ({data:{user: supplied === token ? {id:'synthetic'} : null}})},
      from(table) {
        if (table === 'user_roles') return {select: () => ({eq: async () => ({data:roles.map(role => ({role}))})})};
        if (table === 'customers') return { select: () => ({eq: () => ({single: async () => ({data:{
          id:'fixture', first_name:'Test', last_name:'Customer', email:'fixture@example.invalid',
        }})})}) };
        if (table === 'customer_communications') return {insert: async row => { assert.equal(row.status, 'failed'); return {}; }};
        throw Error('Unexpected test table ' + table);
      },
    };
  }
  function load(file) {
    const source = fs.readFileSync(file, 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022} });
    const exports = {};
    const serve = fn => { handler = fn; };
    vm.runInNewContext(outputText, {
      exports, console, Response, URL, URLSearchParams, Deno:{serve, env:{get:name => env.get(name)}},
      require(spec) {
        if (spec.startsWith('.')) return load(path.resolve(path.dirname(file), spec));
        if (spec.startsWith('https://deno.land/std@') && spec.endsWith('/http/server.ts')) return {serve};
        if (spec.startsWith('https://esm.sh/@supabase/supabase-js@')) return {createClient};
        if (spec === 'npm:twilio@6.3.1') return {default:sdk};
        if (spec.startsWith('npm:resend@')) return { Resend: class {
          emails = { send: async message => { sends++; transport = message; return {error:{message:'synthetic rejection'}}; } };
        }};
        throw Error('Unconfigured module ' + spec);
      },
    }, {filename:file});
    return exports;
  }
  load(path.join(root, fn, 'index.ts'));
  return {
    request: (authenticated = true) => handler(new Request('http://localhost/functions/v1/' + fn, {method:'POST',
      headers:authenticated ? {Authorization:'Bearer ' + token} : {},
      body:JSON.stringify({customerId:'fixture', type:'email', message:'sample'}),})),
    async webhook(signed) {
      const url = env.get('SUPABASE_URL') + '/functions/v1/sms-webhook';
      const fields = { Body:'R', From:'+12025550107', MessageSid:'SM' + randomUUID().replaceAll('-','') };
      const canonical = url + Object.keys(fields).sort().map(k => k + fields[k]).join('');
      const signature = createHmac('sha1', env.get('TWILIO_AUTH_TOKEN')).update(canonical).digest('base64');
      return handler(new Request('http://localhost/functions/v1/sms-webhook', {method:'POST',
        headers:signed ? {'X-Twilio-Signature':signed === 'mismatch' ? 'invalid' : signature} : {}, body:new URLSearchParams(fields)}));
    },
    get sends() {return sends;}, get calls() {return calls;}, get transport() {return transport;},
  };
}

for (const fn of ['admin-stats', 'database-analysis', 'customer-history', 'send-communication']) {
  const guest = runtime(fn), customer = runtime(fn,['customer']);
  assert.equal((await guest.request(false)).status, 401);
  assert.equal(guest.calls, 0);
  assert.equal((await customer.request()).status, 403);
}
for (const fn of ['make-voice-call','sms-webhook','send-appointment-reminder']) {
  const local = runtime(fn);
  assert.equal((await local.request()).status, 503);
  assert.equal(local.calls, 0);
}
const isolated = runtime('send-communication', ['customer','staff']);
assert.equal((await isolated.request()).status, 503);
assert.equal(isolated.sends, 0);
const fakeProvider = runtime('send-communication', ['staff'], true);
assert.equal((await fakeProvider.request()).status, 502);
assert.equal(fakeProvider.sends, 1);
assert.equal(fakeProvider.transport.to[0], 'fixture@example.invalid');
console.log('PASS caller-scoped access checks, disabled transports and synthetic provider rejection');
const inbound = runtime('sms-webhook', [], true);
assert.equal((await inbound.webhook(false)).status, 403);
assert.equal((await inbound.webhook('mismatch')).status, 403);
assert.equal(inbound.calls, 0);
const reply = await inbound.webhook(true);
assert.equal(reply.status, 200);
assert.match(await reply.text(), /<Message>Sample &amp; reply<\/Message>/);
assert.equal(inbound.calls, 1);
console.log('PASS signed SMS request through the provider SDK, offline TwiML response and disabled staging transport');
