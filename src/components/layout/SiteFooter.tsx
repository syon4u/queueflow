import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { visitorLinks } from '@/components/layout/visitorLinks';
import { CONTACT_EMAIL, CONTACT_MAILTO } from '@/lib/contact';

export default function SiteFooter() {
  const { t } = useTranslation();
  return (
    <footer className="bg-[#0b1928] text-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-7">
        <nav aria-label={t('public.layout.footer.quickLinks')} className="flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
          {visitorLinks.map(({ key, icon: Icon, to }) => (
            <Link key={to} to={to} className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium hover:underline">
              <Icon size={17} aria-hidden className="text-sky-300" />
              {t('public.quickActions.' + key + '.title')}
            </Link>
          ))}
        </nav>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 border-t border-white/20 pt-4 text-sm text-slate-300">
          <p>{t('public.layout.footer.rights', { year: new Date().getFullYear() })}</p>
          <a className="inline-flex min-h-11 items-center break-all underline underline-offset-4 hover:text-white" href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>
        </div>
      </div>
    </footer>
  );
}
