import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  return Response.json({ error: 'Inbound SMS commands are disabled pending verified delivery and replay protection' }, { status: 503, headers: corsHeaders });
});
