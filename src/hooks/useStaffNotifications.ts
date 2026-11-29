import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { useQueue } from '@/context/QueueContext';
import { toast } from '@/hooks/use-toast';

// Compare successful, caller-visible reads. Reconnecting or polling uses the
// same notification path without subscribing the browser to appointment rows.
export function useStaffNotifications() {
  const { user } = useAuth();
  const { customers, queueReady } = useQueue();
  const { t } = useTranslation();
  const previous = useRef<{ userId: string; waiting: Set<string> }>();
  const userId = user?.id;

  useEffect(() => {
    if (!userId || !queueReady) return;
    const waiting = new Set(customers.filter(customer => customer.status === 'waiting').map(customer => customer.id));
    const last = previous.current;
    previous.current = { userId, waiting };
    if (last?.userId !== userId) return;

    let count = 0;
    for (const id of waiting) {
      if (!last.waiting.has(id)) count++;
    }
    if (count) toast({ title: t('staff.arrivals', { count }), duration: 5000 });
  }, [customers, queueReady, userId, t]);
}
