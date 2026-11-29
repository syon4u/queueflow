/** Provider calls require an explicit enable on the intended live project. */
export function deliveryEnabled(get: (name: string) => string | undefined) {
  const url = get('SUPABASE_URL');
  return get('QUEUEFLOW_DELIVERY_MODE') === 'live' && !!url &&
    url.replace(/\/$/, '') === 'https://' + 'diadwozorwkzhexhjfgb' + '.supabase.co';
}
