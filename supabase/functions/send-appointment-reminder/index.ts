import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  return Response.json({ error: 'Automatic reminders require verified channel preferences' }, { status: 503, headers: corsHeaders });
});
