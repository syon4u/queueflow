// Run actual edge entrypoints with an in-process Deno.serve adapter, synthetic
// Auth/REST responses, and no network implementation or provider credentials.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHmac, randomUUID } from 'node:crypto';
import { decodeQr } from './integration/decode-qr.mjs';
import { edgeHandler } from './edge-runtime.mjs';

const sdk = createRequire(new URL('./integration/package.json', import.meta.url))('twilio');
const encoder = createRequire(import.meta.url)('qrcode');
const visit = randomUUID(), arrivalPayload = 'QF-ARRIVAL:1:' + randomUUID();
const scheduled = { action: 'scheduled_confirmation', appointmentId: visit, to: 'ignored@example.invalid' };
function runtime(fn, roles = ['staff'], live = false, accept = false) {
  let sends = 0, calls = 0, transport;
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
      rpc: async (name, args) => {
        if (name === 'scheduled_arrival_receipt') {
          assert.equal(args.p_appointment_id, visit);
          return { data: arrivalPayload };
        }
        assert.equal(name, 'current_account_roles'); return {data:roles}; },
      from(table) {
        if (table === 'appointments') {
          return {select: () => ({eq: (id, selected) => ({eq: (field, status) => ({single: async () => {
            assert.equal(id, 'id'); assert.equal(field, 'status'); assert.equal(status, 'scheduled');
            return {data: selected === visit ? {customer_id:'fixture',scheduled_time:'2030-01-02T15:00:00Z'} : null};
          }})})})};
        }
        if (table === 'customers') return { select: () => ({eq: () => ({single: async () => ({data:{
          id:'fixture', first_name:'Test', last_name:'Customer', email:'fixture@example.invalid',
        }})})}) };
        if (table === 'customer_communications') return {insert: async row => { assert.equal(row.status, accept ? 'sent' : 'failed');
          assert.ok(!JSON.stringify(row).includes(arrivalPayload) && !JSON.stringify(row).includes('APT-'));
          return {}; }};
        throw Error('Unexpected test table ' + table);
      },
    };
  }
  const handler = edgeHandler(fn, env, createClient, {
    'npm:qrcode@1.5.4': { default: encoder },
    'npm:twilio@6.3.1': {default:sdk},
    'npm:resend@2.0.0': {Resend: class {
      emails = { send: async message => { sends++; transport = message; return accept ? {data:{id:'offline-receipt'}} : {error:{message:'synthetic rejection'}}; } };
    }},
  });
  return {
    request: (authenticated = true, body = {customerId:'fixture', type:'email', message:'sample'}) => handler(new Request('http://localhost/functions/v1/' + fn, {method:'POST',
      headers:authenticated ? {Authorization:'Bearer ' + token} : {},
      body:JSON.stringify(body),})),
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
const confirmation = runtime('send-communication', ['staff'], true, true);
assert.equal((await confirmation.request(true, {...scheduled, appointmentId:randomUUID()})).status,404);
assert.equal(confirmation.sends,0);
assert.equal((await isolated.request(true,scheduled)).status,503);
assert.equal(isolated.sends,0);
assert.equal((await runtime('send-communication',['customer'],true).request(true,scheduled)).status,403);
assert.equal((await confirmation.request(true,scheduled)).status,200);
const mail = confirmation.transport;
assert.deepEqual(Array.from(mail.to),['fixture@example.invalid']);
assert.match(mail.text,new RegExp('APT-'+visit.slice(0,8).toUpperCase()));
assert.equal(mail.attachments.length,1);
assert.equal(mail.attachments[0].filename,'appointment-arrival.png');
assert.equal(decodeQr(mail.attachments[0].content), arrivalPayload);
assert.equal(confirmation.sends,1);
console.log('PASS authorized scheduled confirmation, stored recipient, exact typed fallback and decoded PNG attachment through offline provider contract');
const inbound = runtime('sms-webhook', [], true);
assert.equal((await inbound.webhook(false)).status, 403);
assert.equal((await inbound.webhook('mismatch')).status, 403);
assert.equal(inbound.calls, 0);
const reply = await inbound.webhook(true);
assert.equal(reply.status, 200);
assert.match(await reply.text(), /<Message>Sample &amp; reply<\/Message>/);
assert.equal(inbound.calls, 1);
console.log('PASS signed SMS request through the provider SDK, offline TwiML response and disabled staging transport');
