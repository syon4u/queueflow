import twilio from 'npm:twilio@6.3.1';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { deliveryEnabled } from '../_shared/delivery.ts';

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  if (!deliveryEnabled(Deno.env.get) || Deno.env.get('QUEUEFLOW_INBOUND_SMS') !== 'enabled') {
    return Response.json({ error: 'Inbound SMS is disabled' }, { status: 503 });
  }
  const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
  const signature = req.headers.get('X-Twilio-Signature');
  if (!authToken || !signature) return new Response(null, { status: 403 });
  if (req.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response(null, { status: 415 });
  }
  const origin = Deno.env.get('SUPABASE_URL')!;
  const canonicalUrl = new URL('/functions/v1/sms-webhook', origin).href;
  const form = await req.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400 });
  const params: Record<string, string> = Object.create(null);
  for (const [key, value] of form) {
    if (typeof value !== 'string' || Object.hasOwn(params, key)) return new Response(null, { status: 400 });
    params[key] = value;
  }
  if (!twilio.validateRequest(authToken, signature, canonicalUrl, params)) return new Response(null, { status: 403 });
  const db = createClient(origin, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('process_verified_sms', {
    p_sid: params.MessageSid, p_from: params.From, p_body: params.Body,
  });
  if (error || typeof data !== 'string') return new Response(null, { status: error?.code === '22023' ? 400 : 503 });
  const message = data.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return new Response('<Response><Message>' + message + '</Message></Response>', { headers: {'Content-Type':'application/xml'} });
});
