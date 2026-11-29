import production from './production-project.json';

interface Target {
  url?: string;
  key?: string;
  project?: string;
  target?: string;
  mode: string;
}

export function resolveTarget({ url, key, project, target, mode }: Target) {
  if (!url || !key?.trim()) throw new Error('Configure the Supabase URL and a public client key.');
  if (key.startsWith('sb_secret_')) throw new Error('Use a publishable client key.');
  if (key.split('.').length === 3) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role !== 'anon') throw new Error();
    } catch {
      throw new Error('Use a public anon token or publishable client key.');
    }
  }
  const endpoint = new URL(url);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/') {
    throw new Error('Expected a Supabase project origin.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (local && ['http:', 'https:'].includes(endpoint.protocol) && (!target || target === 'local')) {
    return { url: endpoint.origin, key };
  }
  if (!key.startsWith('sb_publishable_') && key.split('.').length !== 3) {
    throw new Error('Configure a publishable or legacy anon key for hosted projects.');
  }
  if (mode === 'test' || endpoint.protocol !== 'https:' || !project ||
      endpoint.host !== project + '.supabase.co' || !['staging', 'production'].includes(target || '')) {
    throw new Error('Hosted builds require a matching project ID and explicit deployment target.');
  }
  const isLive = project === production.ref;
  if (isLive !== (target === 'production') || (isLive && mode !== 'production')) {
    throw new Error('Supabase project does not match the deployment target.');
  }
  return { url: endpoint.origin, key };
}
