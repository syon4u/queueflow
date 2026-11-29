import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { KioskArrival } from '@/lib/publicQueue';
import { useTicketReset } from './useTicketReset';

interface ArrivalFormProps {
  office: string;
  busy: boolean;
  error: string | null;
  onSubmit: (receipt: string) => Promise<void>;
}

export function ArrivalForm({ office, busy, error, onSubmit }: ArrivalFormProps) {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  return <form className="mx-auto max-w-xl space-y-5 rounded-xl bg-white p-8" onSubmit={async event => {
    event.preventDefault();
    const input = field.current;
    if (!input || busy) return;
    const receipt = input.value.trim();
    input.value = '';
    await onSubmit(receipt);
    field.current?.focus();
  }}>
    <h2 className="text-2xl font-bold">{t('public.kiosk.arrival.action')}</h2>
    <p>{office}</p>
    <p id="scan-instructions">{t('public.kiosk.arrival.instructions')}</p>
    <label className="block font-medium" htmlFor="arrival-code">{t('public.kiosk.arrival.field')}</label>
    <Input id="arrival-code" ref={field} aria-describedby="scan-instructions" maxLength={128}
      required autoComplete="off" autoCapitalize="none" spellCheck={false} readOnly={busy} />
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <Button type="submit" disabled={busy}>{t('public.kiosk.arrival.submit')}</Button>
  </form>;
}

export function ArrivalTicket({ ticket, onStartOver }: { ticket: KioskArrival; onStartOver: () => void }) {
  const { t } = useTranslation();
  const { countdown, extensions, requestMoreTime } = useTicketReset(onStartOver);
  return <section className="mx-auto max-w-xl space-y-4 rounded-xl bg-white p-8">
    <h2 className="text-2xl font-bold" aria-describedby="arrival-details">{t('public.statusLabels.' + ticket.status)}</h2>
    <div id="arrival-details">
      <p>{t('public.kiosk.ticket.header')} #{ticket.ticket_number}</p>
      {ticket.position != null && <p>{t('public.kiosk.ticket.queuePosition')} #{ticket.position}</p>}
      <p>{t('public.kiosk.ticket.resetNotice')}</p>
    </div>
    <p role="status">{extensions > 0 && <span key={extensions}>{t('public.kiosk.ticket.extended')}</span>}</p>
    <div className="flex gap-3">
      <Button variant="outline" onClick={requestMoreTime}>{t('public.kiosk.ticket.moreTime')}</Button>
      <Button onClick={onStartOver}>{t('public.kiosk.ticket.finish')} <span aria-hidden="true">({countdown}s)</span></Button>
    </div>
  </section>;
}
