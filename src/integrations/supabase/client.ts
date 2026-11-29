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
