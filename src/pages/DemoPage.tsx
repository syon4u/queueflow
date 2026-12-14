import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Monitor, RotateCcw, Smartphone, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logoTile from '@/assets/logo-tile.svg';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import i18n from '@/i18n/i18n';
import en from '@/i18n/locales/demo/en.json';
import es from '@/i18n/locales/demo/es.json';
import ht from '@/i18n/locales/demo/ht.json';
import pt from '@/i18n/locales/demo/pt.json';
import '@/styles/landing.css';
import '@/styles/demo.css';

for (const [locale, copy] of Object.entries({ en, es, ht, pt })) {
  i18n.addResourceBundle(locale, 'demo', copy);
}

const services = { pickup: 8, application: 20 } as const;
const first = { id: 'A-104', service: 'review', minutes: 37 } as const;
const myId = 'A-105';
const story = [
  { message: 'start', action: 'join' },
  { message: 'joined', action: 'call' },
  { message: 'firstCalled', action: 'serve' },
  { message: 'ready', action: 'call' },
  { message: 'called', action: 'serve' },
  { message: 'done', action: 'again' },
] as const;

// An in-memory walkthrough. All three views derive from one step, with no
// timers, account state, appointment writes or persistent ticket identifiers.
export default function DemoPage() {
  const { t } = useTranslation('demo');
  const [step, setStep] = useState(0);
  const [service, setService] = useState<keyof typeof services>('pickup');
  const mine = { id: myId, service, minutes: services[service] };
  const visits = step === 0 ? [first] : [first, mine];
  const completed = step === 5 ? 2 : step >= 3 ? 1 : 0;
  const remaining = visits.slice(completed);
  const serving = step === 2 || step === 4;
  const head = remaining[0];
  const position = remaining.findIndex(visit => visit.id === myId) + 1;
  const wait = remaining.slice(0, position - 1).reduce((sum, visit) => sum + visit.minutes, 0);
  const { message, action } = story[step];
  const primary = useRef<HTMLButtonElement>(null);
  const revealAction = useRef(false);
  // Adding a second row or a translated message can move the button below
  // the fold. Keep the action available without moving keyboard focus.
  useLayoutEffect(() => {
    if (revealAction.current) {
      revealAction.current = false;
      primary.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [step]);
  const title = t('title');
  useEffect(() => {
    const original = document.title;
    document.title = title + ' · QueueFlow';
    return () => { document.title = original; };
  }, [title]);

  function advance() {
    revealAction.current = true;
    if (action === 'again') reset();
    else setStep(step + 1);
  }

  function reset() {
    setStep(0);
    setService('pickup');
  }

  return (
    <div className="landing qf-demo">
      <header>
        <div className="demo-wrap flex items-center justify-between gap-3 py-3">
          <Link to="/" reloadDocument className="flex min-h-11 items-center gap-2.5">
            <img src={logoTile} alt="" width={32} height={32} />
            <span className="qf-wordmark text-xl">QueueFlow</span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>
      <main data-testid="queue-demo" className="demo-wrap">
        <div className="demo-intro">
          <div className="flex items-center justify-between gap-2">
            <p className="qf-eyebrow">{title}</p>
            <button type="button" className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700 hover:underline" onClick={reset}>
              <RotateCcw size={16} aria-hidden />{t('reset')}
            </button>
          </div>
          <h1>{t('heading')}</h1>
          <p className="mt-2 text-slate-600">{t('notice')}</p>
        </div>

        <div className="demo-panels">
          <section className="demo-ticket" data-testid="demo-visitor">
            <h2><Smartphone aria-hidden size={20}/>{t('visitor')}</h2>
            {step === 0 ? (
              <fieldset>
                <legend>{t('choose')}</legend>
                {(Object.keys(services) as Array<keyof typeof services>).map(key => (
                  <label key={key}>
                    <input type="radio" name="sample-service" checked={service === key} onChange={() => setService(key)} />
                    <span>{t(key)}</span>
                    <span>{services[key]} min</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <div className="demo-receipt">
                <div>
                  <p className="qf-eyebrow">{t('ticket')}</p>
                  <strong className="qf-signage">{myId}</strong>
                  <p className="text-sm text-slate-600">{t(service)} · {mine.minutes} min</p>
                </div>
                {step < 4 ? (
                  <dl>
                    <div><dt>{t('position')}</dt><dd data-testid="demo-position">{position}</dd></div>
                    <div><dt>{t('wait')}</dt><dd data-testid="demo-wait">{wait} min</dd></div>
                  </dl>
                ) : (
                  <p className="demo-outcome"><CheckCircle2 aria-hidden size={22}/>{t(step === 4 ? 'counter' : 'finish')}</p>
                )}
              </div>
            )}
          </section>

          <section className="demo-screen on-ink" data-testid="demo-board">
            <h2><Monitor aria-hidden size={19}/>{t('board')}</h2>
            <div>
              <span>{head && t(serving ? 'serving' : 'next')}</span>
              <strong className="qf-signage" key={head?.id}>{head?.id ?? t('complete')}</strong>
              {serving && <span>{t('counter')}</span>}
            </div>
          </section>

          <section className="demo-staff" data-testid="demo-desk">
            <h2><Users aria-hidden size={20}/>{t('desk')}</h2>
            <ul>
              {visits.map((visit, i) => {
                const state = i < completed ? 'served' : serving && head === visit ? 'serving' : 'waiting';
                return (
                  <li key={visit.id} data-state={state}>
                    <strong>{visit.id}</strong>
                    <span>{t(visit.service)} <small>{visit.minutes} min</small></span>
                    <span>{state === 'served' && <Check aria-hidden size={15}/>}{t(state)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
        <div className="demo-actions">
          <div className="demo-progress" aria-hidden="true">
            {story.slice(1).map(({message}, i) => <span key={message} data-done={step > i} />)}
          </div>
          <p role="status" aria-atomic="true" aria-live="polite">
            {t(message, { first: first.id, mine: myId, minutes: first.minutes, desk: t('counter') })}
          </p>
          <button ref={primary} type="button" className="qf-btn qf-btn-brand" onClick={advance}>
            {t(action)}<ArrowRight aria-hidden size={19}/>
          </button>
        </div>
        {action === 'again' && (
          <Link className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline underline-offset-4" to="/pricing">
            {t('public.hero.seePricing', { ns: 'translation' })}
          </Link>
        )}
      </main>
    </div>
  );
}
