import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/hooks/use-toast';

export function Toaster() {
  const { t } = useTranslation();
  const { toasts } = useToast();
  const notice = toasts.find(item => item.open);
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const touchX = useRef<number>();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inactive, setInactive] = useState(false);
  const remaining = useRef(5000);
  const paused = hovered || focused || inactive;

  const close = useCallback(() => {
    if (panel.current?.contains(document.activeElement) && previous.current?.isConnected) previous.current.focus();
    notice?.onOpenChange?.(false);
    setHovered(false);
    setFocused(false);
  }, [notice]);

  useEffect(() => {
    const focus = () => setInactive(document.hidden || !document.hasFocus());
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && notice && panel.current?.contains(event.target as Node)) {
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'F8' || !panel.current?.hasAttribute('data-open') ||
          document.querySelector('[role="dialog"][data-state="open"]')) return;
      event.preventDefault();
      panel.current.focus();
    };
    window.addEventListener('keydown',shortcut);
    window.addEventListener('focus',focus);
    window.addEventListener('blur',focus);
    document.addEventListener('visibilitychange',focus);
    return () => {
      window.removeEventListener('keydown',shortcut);
      window.removeEventListener('focus',focus);
      window.removeEventListener('blur',focus);
      document.removeEventListener('visibilitychange',focus);
    };
  }, [notice,close]);

  useEffect(() => { remaining.current = notice?.duration ?? 5000; }, [notice?.id,notice?.duration]);
  useEffect(() => {
    if (!notice || paused || !Number.isFinite(remaining.current)) return;
    const at = performance.now();
    const timer = window.setTimeout(() => notice.onOpenChange?.(false),remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0,remaining.current - (performance.now()-at));
    };
  }, [notice,paused]);

  return <div ref={panel} tabIndex={-1} role="region" aria-label={t('staff.notifications')}
    data-open={notice ? '' : undefined}
    className={notice ? 'fixed top-2 right-2 z-[100] w-[min(26rem,calc(100vw-1rem))] rounded-md border bg-white p-4 pr-12 text-slate-950 shadow-lg sm:top-auto sm:bottom-2' : 'sr-only'}
    onFocus={event => {
      if (!panel.current?.contains(event.relatedTarget) && event.relatedTarget instanceof HTMLElement) previous.current = event.relatedTarget;
      setFocused(true);
    }}
    onBlur={event => { if (!panel.current?.contains(event.relatedTarget)) setFocused(false); }}
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onPointerDown={event => { touchX.current = event.pointerType === 'touch' ? event.clientX : undefined; }}
    onPointerCancel={() => { touchX.current = undefined; }}
    onPointerUp={event => { if (touchX.current !== undefined && event.clientX - touchX.current > 50) close(); touchX.current = undefined; }}
  >
    <div role="status" aria-atomic="true" aria-live={notice?.variant === 'destructive' || notice?.type === 'foreground' ? 'assertive' : 'polite'}>
      {notice?.title && <div className="font-semibold">{notice.title}</div>}
      {notice?.description && <div className="text-sm">{notice.description}</div>}
    </div>
    {notice && <>
      {notice.action}
      <button className="absolute right-2 top-2 rounded p-1" aria-label={t('common.close')} onClick={close}>
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </>}
  </div>;
}
