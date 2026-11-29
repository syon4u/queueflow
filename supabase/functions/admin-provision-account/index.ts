import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { withAuth } from '../_shared/auth.ts';
import { corsHeaders } from '../_shared/cors.ts';

const reply = (status: number, result: string) => Response.json({ result }, { status, headers: corsHeaders });

Deno.serve(withAuth(async (req, { user }) => {
  if (req.method !== 'POST') return reply(405, 'method');
  if (Deno.env.get('QUEUEFLOW_ACCOUNT_PROVISIONING') !== 'enabled') return reply(503, 'disabled');
  const body = await req.json().catch(() => null);
  if (!body || typeof body.email !== 'string' || Object.keys(body).length !== 1) return reply(400, 'invalid');
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, 'invalid');

  // Only the Auth administrator API creates an identity. The signup trigger
  // creates its customer profile and assignment in the same DB transaction.
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) return reply(503, 'disabled');
  const service = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await service.auth.admin.createUser({
    email, email_confirm: false, app_metadata: { provisioned_by: user.id },
  });
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return reply(200, 'exists');
  if (error || !data.user) return reply(502, 'unknown');
  return reply(201, 'created');
}, ['admin']));
