import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Entry = { name: string | null; description: string | null; revision: string };
type Scope = { serviceId: string; officeId: string };
const languages = { en: 'English', es: 'Español', ht: 'Kreyòl ayisyen', pt: 'Português' };
type Language = keyof typeof languages;

interface FormProps extends Scope {
  language: Language;
  entry: Entry | null;
  reload: () => void;
  saving: () => void;
  saved: (entry: Entry | null) => void;
}

function TranslationForm({ serviceId, officeId, language, entry, reload, saving, saved }: FormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(entry?.name ?? '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const fields = { name: name.trim() || null, description: description.trim() || null };
  const changed = fields.name !== (entry?.name ?? null) || fields.description !== (entry?.description ?? null);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!changed || busy) return;
    saving();
    setBusy(true);
    setFailed(false);
    const key = { service_id: serviceId, location_id: officeId, language };
    try {
      const table = supabase.from('service_translations');
      const remove = !fields.name && !fields.description;
      let command;
      if (entry) {
        const mutation = remove ? table.delete() : table.update(fields);
        command = mutation.match({ ...key, revision: entry.revision });
      } else {
        command = table.insert({ ...key, ...fields });
      }
      const { data, error } = await command.select('name,description,revision').single();
      if (error) throw error;
      saved(remove ? null : data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          {t('admin.visitorText.name')}
          <Input value={name} maxLength={250} onChange={event => setName(event.target.value)} />
        </label>
        <label className="block">
          {t('admin.visitorText.description')}
          <Textarea value={description} maxLength={4000} onChange={event => setDescription(event.target.value)} />
        </label>
        {failed && (
          <div role="alert">
            {t('admin.visitorText.failed')}{' '}
            <Button type="button" variant="outline" onClick={reload}>{t('admin.visitorText.reload')}</Button>
          </div>
        )}
        <Button type="submit" disabled={!changed || busy}>{t('admin.visitorText.save')}</Button>
      </fieldset>
    </form>
  );
}

function LanguageEditor({ serviceId, officeId, language, userId }: Scope & { language: Language; userId: string }) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [didSave, setDidSave] = useState(false);
  const [generation, setGeneration] = useState(0);
  const key = ['edit-service-text', userId, officeId, serviceId, language];
  const row = useQuery({
    queryKey: key,
    retry: false,
    // Preserve a draft during refocus or reconnect. The revision guards its eventual save.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('service_translations').select('name,description,revision')
        .match({ service_id: serviceId, location_id: officeId, language }).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  async function reload() {
    const result = await row.refetch();
    if (!result.isError) setGeneration(previous => previous + 1);
  }
  function saved(entry: Entry | null) {
    cache.setQueryData(key, entry);
    void cache.invalidateQueries({ queryKey: ['visitor-service-text', language] });
    setDidSave(true);
  }

  return (
    <>
      {row.isError && (
        <p role="alert">
          {t('admin.visitorText.loadError')}{' '}
          <Button type="button" onClick={reload}>{t('admin.visitorText.reload')}</Button>
        </p>
      )}
      {row.isSuccess && (
        <TranslationForm key={[row.data?.revision, generation].join('/')} serviceId={serviceId} officeId={officeId}
          entry={row.data} language={language} reload={reload} saving={() => setDidSave(false)} saved={saved} />
      )}
      <p role="status" aria-atomic="true">{didSave && t('admin.visitorText.saved', { language: languages[language] })}</p>
    </>
  );
}

export function ServiceTranslations({ serviceId, officeId }: Scope) {
  const { user, roles } = useAuth();
  const { t } = useTranslation();
  const [language, setLanguage] = useState<Language>('en');
  const admin = roles.includes('admin');
  const scope = useQuery({
    queryKey: ['service-text-offices', user?.id],
    enabled: admin && !!user,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_calendar_offices');
      if (error) throw error;
      return (data as { id: string }[]).map(office => office.id);
    },
  });
  if (!admin || !user) return null;
  if (scope.isError) {
    return (
      <p role="alert">
        {t('admin.visitorText.loadError')}{' '}
        <Button type="button" onClick={() => void scope.refetch()}>{t('admin.visitorText.reload')}</Button>
      </p>
    );
  }
  if (!scope.data?.includes(officeId)) return null;
  return (
    <section aria-label={t('admin.visitorText.title')} className="border-t pt-4 space-y-3">
      <h3 className="font-semibold">{t('admin.visitorText.title')}</h3>
      <p className="text-sm">{t('admin.visitorText.hint')}</p>
      <label className="block">
        {t('admin.visitorText.language')}
        <select className="ml-2 rounded-md border p-2" value={language} onChange={event => setLanguage(event.target.value as Language)}>
          {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <LanguageEditor key={[user.id, officeId, serviceId, language].join('/')} userId={user.id}
        serviceId={serviceId} officeId={officeId} language={language} />
    </section>
  );
}
