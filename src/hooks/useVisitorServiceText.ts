import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';

type Translation = { service_id: string; location_id: string; name: string | null; description: string | null };

/** Resolve published copy by office and catalog ID. Saved names still determine booking identity. */
export function useVisitorServiceText(serviceIds: readonly (string | null | undefined)[]) {
  const { i18n } = useTranslation();
  const language = i18n.language?.toLowerCase().split('-')[0] ?? 'en';
  const ids = [...new Set(serviceIds.filter((id): id is string => !!id))].sort();
  const query = useQuery({
    queryKey: ['visitor-service-text', language, ids],
    enabled: ids.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const rows: Translation[] = [];
      // Keep each catalog query inside URL and PostgREST page limits.
      for (let offset = 0; offset < ids.length; offset += 100) {
        const { data, error } = await supabase.from('service_translations')
          .select('service_id,location_id,name,description').eq('language', language)
          .in('service_id', ids.slice(offset, offset + 100)).abortSignal(signal);
        if (error) throw error;
        rows.push(...data);
      }
      return rows;
    },
  });
  const index = useMemo(() => new Map(query.data?.map(row => [row.service_id + '/' + row.location_id, row])), [query.data]);
  return (id?: string | null, office?: string | null) => index.get(id + '/' + office);
}
