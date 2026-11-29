import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders } from '../_shared/cors.ts';

// Legacy signup webhook. The auth.users trigger creates the profile and customer
// role atomically; a retried webhook must never overwrite an employee assignment.
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const secret = Deno.env.get('QUEUEFLOW_SIGNUP_WEBHOOK_SECRET');
  if (!secret || req.headers.get('Authorization') !== 'Bearer ' + secret) return new Response(null, { status: 403 });
  const payload = await req.json().catch(() => null);
  const id = payload?.record?.id ?? payload?.user?.id;
  if (!id) return new Response(null, { status: 400 });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.from('user_roles').select('role').eq('user_id', id);
  if (error || !data?.length) return Response.json({ error: 'Signup provisioning incomplete' }, { status: 409 });
  return Response.json({ message: 'Role already assigned', role: data[0].role });
});
