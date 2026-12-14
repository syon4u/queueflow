import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router-dom';
import { Menu } from 'lucide-react';
import ThemeToggle from '@/components/ui/theme-toggle';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import logo from '@/assets/logo-tile.svg';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { visitorLinks } from '@/components/layout/visitorLinks';

interface SiteHeaderProps {
  title?: string;
  subtitle?: string;
}

export default function SiteHeader(_props: SiteHeaderProps) {
  const { user, roles, role, loading } = useAuth();
  const assigned = roles ?? (role ? [role] : []);
  const { t } = useTranslation();
  const links: { label: string; to: string }[] = visitorLinks.map(({ key, to }) => ({ label: t('public.quickActions.' + key + '.title'), to }));
  // Mirror the existing routes for discoverability only. Route and database
  // authorization still decide which actions and locations are available.
  if (user) {
    links.push({ label: t('public.nav.profile'), to: '/profile' });
    if (assigned.includes('staff') || assigned.includes('admin')) {
      links.push({ label: t('public.nav.staffDashboard'), to: '/staff' });
    }
    if (assigned.includes('power_user') || assigned.includes('admin')) {
      links.push({ label: t('public.nav.powerUserDashboard'), to: '/power-user' });
    }
    if (assigned.includes('admin')) links.push({ label: t('public.nav.adminDashboard'), to: '/admin' });
    if (assigned.some(r => ['admin', 'staff', 'power_user', 'manager'].includes(r))) {
      links.push({ label: t('public.nav.performanceReport'), to: '/performance-report' });
    }
  } else if (!loading) {
    links.push({ label: t('public.nav.signIn'), to: '/auth' });
  }

  return (
    <header className="bg-[#0b1928] text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-1 px-3 py-3 sm:px-7">
        <Link to="/" className="flex min-h-11 items-center gap-2 rounded-lg font-['Bricolage_Grotesque',sans-serif] text-lg font-bold tracking-tight focus-visible:outline-white sm:text-xl">
          <img src={logo} alt="" width={30} height={30} />QueueFlow
        </Link>
        <div className="flex items-center gap-1 text-foreground sm:gap-2">
          <LanguageSwitcher />
          <ThemeToggle className="text-white hover:bg-white/15" />
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('public.layout.menu')} className="size-11 text-white hover:bg-white/15 hover:text-white">
                <Menu aria-hidden size={22} />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" aria-describedby={undefined} className="w-full max-w-sm overflow-y-auto">
              <SheetHeader><SheetTitle>{t('public.layout.menu')}</SheetTitle></SheetHeader>
              <nav aria-label={t('public.layout.menu')} className="mt-5 grid gap-1">
                {links.map(({label, to}) => (
                  <SheetClose key={to} asChild>
                    <NavLink to={to} className="flex min-h-11 items-center rounded-lg px-3 py-2 font-medium hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-bold">
                      {label}
                    </NavLink>
                  </SheetClose>
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
