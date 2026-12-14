import { useId, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { StaffQueueFilters } from './useStaffQueueFilters';
import { useQueueCopy } from './useQueueCopy';

interface Props {
  filters: StaffQueueFilters;
  shown: number;
  total: number;
  showAllStatuses: boolean;
}

export function StaffQueueFilterBar({ filters, shown, total, showAllStatuses }: Props) {
  const { t } = useTranslation();
  const copy = useQueueCopy();
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  const clear = () => {
    filters.clear();
    search.current?.focus();
  };

  return (
    <div className="mb-3 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[2_1_15rem] space-y-1">
          <Label htmlFor={id}>{copy.search}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-600" aria-hidden />
            <Input
              ref={search} id={id} type="search" autoComplete="off" spellCheck={false}
              className="pl-9" value={filters.query}
              onChange={event => filters.setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  clear();
                }
              }}
            />
          </div>
        </div>
        <div className="min-w-0 flex-[1_1_11rem] space-y-1">
          <Label htmlFor={id + '-status'}>{t('appointments.status')}</Label>
          <select id={id + '-status'} value={filters.status}
            onChange={event => filters.setStatus(event.target.value as StaffQueueFilters['status'])}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="">{copy.all}</option>
            <option value="waiting">{copy.waiting}</option>
            <option value="serving">{copy.serving}</option>
            {showAllStatuses && <option value="served">{copy.served}</option>}
            {showAllStatuses && <option value="no_show">{copy.no_show}</option>}
          </select>
        </div>
        <Button type="button" variant="outline" disabled={!filters.status && !filters.query} onClick={clear}>
          <X aria-hidden />{copy.clear}
        </Button>
      </div>
      <p role="status" aria-atomic="true" className="text-sm tabular-nums text-slate-700">{copy.count(shown,total)}</p>
    </div>
  );
}
