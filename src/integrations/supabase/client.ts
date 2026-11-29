import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { resolveTarget } from './config';

const config = resolveTarget({
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY,
  project: import.meta.env.VITE_SUPABASE_PROJECT_ID,
  target: import.meta.env.VITE_QUEUEFLOW_TARGET,
  mode: import.meta.env.MODE,
});

export const smsWebhookUrl = new URL('/functions/v1/sms-webhook', config.url).href;
export const supabase = createClient<Database>(config.url, config.key, {
  // Detect a half-open socket using the transport heartbeat. This sends no queue reads.
  realtime: { heartbeatIntervalMs: 5000 },
});

// The pinned client initially uses the publishable key for channel joins.
// Select the current identity before the first join, including after logout.
export async function prepareRealtimeSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token ?? config.key;
  if (supabase.realtime.accessTokenValue !== token) await supabase.realtime.setAuth(token);
}
