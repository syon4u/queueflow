import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Day = { open: string; close: string; walkUntil: string | null };
type Schedule = { zone: string; finishByClose: boolean; week: (Day | null)[]; dates: Record<string, Day | null> };
type Office = { id: string; name: string; company: string; revision: number; schedule: Schedule | null };
type Preview = { receipt: string; affected: { ticket: string; scheduled: number }[] };

const inputClass = 'rounded-md border bg-background px-2 py-2 text-sm';
const draftDay = (): Day => ({open: '', close: '', walkUntil: null});

function DayHours({ label, day, change }: {label: string; day: Day | null; change: (day: Day | null) => void}) {
  const { t } = useTranslation();
  return <fieldset className="space-y-2 rounded-md border p-3">
    <legend className="px-1 font-medium">{label}</legend>
    <label className="flex items-center gap-2"><input type="checkbox" checked={day !== null}
      onChange={e => change(e.target.checked ? draftDay() : null)} />{t('admin.calendar.openDay')}</label>
    {day && <div className="flex flex-wrap gap-3">
      {(['open', 'close', 'walkUntil'] as const).map(field => <label key={field} className="grid gap-1 text-sm">
        {t('admin.calendar.' + field)}
        <input className={inputClass} type="time" step="60" required={field !== 'walkUntil'}
          value={day[field] ?? ''} onChange={e => change({...day, [field]: e.target.value || (field === 'walkUntil' ? null : '')})} />
      </label>)}
    </div>}
  </fieldset>;
}

function formatReservation(epoch: number, language: string, zone: string) {
  const date = new Date(epoch * 1000);
  try {
    return new Intl.DateTimeFormat(language, {dateStyle:'medium', timeStyle:'short', timeZone:zone}).format(date);
  } catch {
    // A server may have a newer IANA time zone database than the browser.
    return date.toISOString();
  }
}

function Editor({office, saved, reload, onEdit}: {office: Office; onEdit: () => void; saved: (office: Office) => void; reload: () => void}) {
  const {t, i18n} = useTranslation();
  const [zone, setZone] = useState(office.schedule?.zone ?? '');
  const [boundary, setBoundary] = useState(office.schedule ? (office.schedule.finishByClose ? 'finish' : 'start') : '');
  const [week, setWeek] = useState<(Day|null)[]>(office.schedule?.week ?? Array(7).fill(null));
  const [dates, setDates] = useState<Schedule['dates']>(office.schedule?.dates ?? {});
  const [newDate, setNewDate] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const weekDay = new Intl.DateTimeFormat(i18n.language, {weekday:'long', timeZone:'UTC'});

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const schedule = {zone: zone.trim(), finishByClose: boundary === 'finish', week, dates};
    try {
      const {data, error: failure} = await supabase.rpc('admin_office_calendar', {
        p_office:office.id, p_revision:office.revision, p_schedule:schedule, p_receipt:preview?.receipt ?? null,
      });
      if (failure) throw failure;
      if (preview) {
        const {revision} = data as {revision:number};
        if (revision !== office.revision + 1) throw Error('Unexpected revision');
        saved({...office, revision, schedule});
      } else {
        const result = data as Preview;
        if (!result?.receipt || !Array.isArray(result.affected)) throw Error('Unexpected preview');
        setPreview(result);
      }
    } catch (issue) {
      const message = issue && typeof issue === 'object' && 'message' in issue ? String(issue.message) : '';
      let key = 'failure';
      if (message.includes('time zone')) key = 'zoneError';
      else if (/Invalid office|Invalid calendar|date\/time|date out of range/.test(message)) key = 'invalid';
      else if (/calendar changed|Preview changed/.test(message)) key = 'conflict';
      setError(t('admin.calendar.' + key));
      setPreview(null);
    } finally { setBusy(false); }
  }

  function edit() { onEdit(); setPreview(null); setError(''); }
  return <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={busy} className="space-y-4">
      <label className="grid gap-1">{t('admin.calendar.zone')}
        <input required className={inputClass} value={zone} list="calendar-zones" placeholder="America/New_York"
          onChange={e => { edit(); setZone(e.target.value); }} />
      </label>
      <datalist id="calendar-zones">{zones.map(z => <option key={z} value={z} />)}</datalist>
      <label className="grid gap-1">{t('admin.calendar.boundary')}
        <select required className={inputClass} value={boundary} onChange={e => { edit(); setBoundary(e.target.value); }}>
          <option value="">{t('admin.calendar.choose')}</option>
          <option value="start">{t('admin.calendar.start')}</option><option value="finish">{t('admin.calendar.finish')}</option>
        </select>
      </label>
      <p className="text-sm text-muted-foreground">{t('admin.calendar.rules')}</p>
      <div className="grid gap-2 md:grid-cols-2">{week.map((day, index) =>
        <DayHours key={index} label={weekDay.format(Date.UTC(2024,0,1+index))} day={day} change={value => {
          edit(); setWeek(week.map((d,i) => i===index ? value : d));
        }} />)}</div>
      <h4 className="font-semibold">{t('admin.calendar.exceptions')}</h4>
      {Object.keys(dates).sort().map(date => <div key={date} className="space-y-1">
        <DayHours label={date} day={dates[date]} change={day => { edit(); setDates({...dates, [date]:day}); }} />
        <Button type="button" variant="outline" onClick={() => {
          edit(); const next = {...dates}; delete next[date]; setDates(next);
        }}>{t('admin.calendar.remove', {date})}</Button>
      </div>)}
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">{t('admin.calendar.date')}<input type="date" className={inputClass}
          value={newDate} onChange={e => setNewDate(e.target.value)} /></label>
        <Button type="button" variant="outline" disabled={!newDate || Object.prototype.hasOwnProperty.call(dates,newDate)} onClick={() => {
          edit(); setDates({...dates,[newDate]:null}); setNewDate('');
        }}>{t('admin.calendar.add')}</Button>
      </div>
      <p role="status" aria-atomic="true">{preview ? t('admin.calendar.impact', {count: preview.affected.length}) : ''}</p>
      {preview && preview.affected.length > 0 && <section aria-label={t('admin.calendar.preview')} className="rounded border p-3">
        <ul className="mt-2 max-h-48 overflow-auto">
          {preview.affected.map((a,i) => <li key={i}>#{a.ticket} · {formatReservation(a.scheduled, i18n.language, zone.trim())}</li>)}
        </ul>
      </section>}
      {error && <div role="alert"><p>{error}</p><Button type="button" variant="outline" onClick={reload}>{t('admin.calendar.reload')}</Button></div>}
      <Button type="submit" disabled={busy || !!newDate}>{t(preview ? 'admin.calendar.save' : 'admin.calendar.preview')}</Button>
    </fieldset>
  </form>;
}

const intl = Intl as typeof Intl & {supportedValuesOf?: (key: 'timeZone') => string[]};
const zones = [...new Set(['UTC', ...(intl.supportedValuesOf?.('timeZone') ?? [])])];

export function OfficeCalendars() {
  const {t} = useTranslation();
  const {user} = useAuth();
  const cache = useQueryClient();
  const [selected, select] = useState('');
  const [confirmation, confirm] = useState('');
  const [generation, reset] = useState(0);
  const key = ['admin-office-calendars', user?.id];
  const query = useQuery({queryKey:key, enabled:!!user?.id, staleTime:Infinity, retry:false, queryFn:async () => {
    const {data,error} = await supabase.rpc('admin_calendar_offices');
    if (error) throw error;
    return data as Office[];
  }});
  const offices = query.data ?? [];
  const office = offices.find(o => o.id === selected);
  return <Card role="group" aria-labelledby="admin-office-hours">
    <CardHeader><CardTitle id="admin-office-hours">{t('admin.officeHours')}</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {query.isLoading ? <p role="status">{t('admin.calendar.loading')}</p> : query.isError ?
        <div role="alert">{t('admin.calendar.readError')} <Button variant="outline" onClick={() => void query.refetch()}>{t('admin.calendar.reload')}</Button></div> :
        offices.length === 0 ? <p>{t('admin.officeHoursUnavailable')}</p> :
        <label className="grid gap-1">{t('admin.calendar.office')}<select className={inputClass} value={selected}
          onChange={e => { select(e.target.value); confirm(''); }}>
          <option value="">{t('admin.calendar.choose')}</option>
          {offices.map(o => <option key={o.id} value={o.id}>{o.company} · {o.name}</option>)}
        </select></label>}
      <p role="status" aria-atomic="true">{confirmation}</p>
      {office && !query.isError && <Editor key={[office.id,office.revision,generation].join('/')} office={office} onEdit={() => confirm('')} reload={async () => {
        const result = await query.refetch();
        if (!result.isError) reset(v => v+1);
      }} saved={next => {
        cache.setQueryData<Office[]>(key, rows => rows?.map(o => o.id === next.id ? next : o));
        confirm(t('admin.calendar.saved',{office:next.name, revision:next.revision}));
      }} />}
    </CardContent>
  </Card>;
}
