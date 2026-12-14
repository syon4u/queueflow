import { CalendarDays, MapPin, BriefcaseBusiness } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useBookingCopy } from './useBookingCopy';

interface VisitSummaryProps {
  service?: string | null;
  duration?: number | null;
  office?: string | null;
  address?: string | null;
  time: Date | null;
}

/** Use the same device time zone as bookingInstant, including on the receipt. */
export function VisitSummary({ service, duration, office, address, time }: VisitSummaryProps) {
  const { t, i18n } = useTranslation();
  const copy = useBookingCopy();
  const locale = i18n.language;
  const validTime = time && Number.isFinite(time.getTime()) ? time : null;
  const scheduled = validTime?.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <dl className="booking-summary space-y-5">
      <div>
        <dt><BriefcaseBusiness aria-hidden="true" />{copy.service}</dt>
        <dd>{service || '—'}
          {duration != null && <small>{t('public.booking.serviceLocation.minutes', { count: duration })}</small>}
        </dd>
      </div>
      <div>
        <dt><MapPin aria-hidden="true" />{copy.office}</dt>
        <dd>{office || '—'}{address && <small>{address}</small>}</dd>
      </div>
      <div>
        <dt><CalendarDays aria-hidden="true" />{copy.when}</dt>
        <dd>{validTime ? <time dateTime={validTime.toISOString()}>{scheduled}</time> : '—'}
          <small>{zone}</small>
        </dd>
      </div>
    </dl>
  );
}
