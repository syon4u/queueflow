import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UserAdministrationTab } from '@/components/power-user/tabs/UserAdministrationTab';

export function AccountsTab() {
  const { t } = useTranslation();
  const queries = useQueryClient();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'created' | 'exists' | 'disabled' | 'unknown' | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setResult(null);
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-provision-account', { body: { email } });
      if (error || !['created','exists'].includes(data?.result)) {
        setResult(error?.context?.status === 503 ? 'disabled' : 'unknown');
      } else {
        setResult(data.result);
        if (data.result === 'created') {
          setEmail('');
          void queries.invalidateQueries({queryKey:['power-user-administration']});
          void queries.invalidateQueries({queryKey:['admin-header-total-users']});
        }
      }
    } catch { setResult('unknown'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-6">
    <form onSubmit={submit} className="max-w-xl space-y-3">
      <h2 className="text-2xl font-bold">{t('admin.accounts.create')}</h2>
      <p>{t('admin.accounts.description')}</p>
      <Label htmlFor="provision-email">{t('admin.accounts.email')}</Label>
      <Input type="email" id="provision-email" value={email} required maxLength={254}
        autoComplete="off" onChange={e => { setEmail(e.target.value); setResult(null); }} />
      <Button type="submit" disabled={busy}>{t('admin.accounts.create')}</Button>
      <p role="status" aria-atomic="true">{result && t('admin.accounts.' + result)}</p>
    </form>
    <UserAdministrationTab />
  </section>;
}
