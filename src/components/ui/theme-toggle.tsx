import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';

function preferredTheme() {
  try {
    const choice = localStorage.getItem('theme');
    if (choice === 'light' || choice === 'dark') return choice === 'dark';
  } catch { /* Private browsing may disable storage. */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const [dark, setDark] = useState(preferredTheme);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  function toggle() {
    setDark(!dark);
    try { localStorage.setItem('theme', dark ? 'light' : 'dark'); }
    catch { /* The current screen can still change theme. */ }
  }

  return (
    <button type="button" className={'inline-flex size-11 items-center justify-center rounded-lg ' + className}
      onClick={toggle} aria-label={t('public.layout.darkMode')} aria-pressed={dark}>
      {dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
    </button>
  );
}
