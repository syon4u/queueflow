import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useUserQueries } from './user-administration/hooks/useUserQueries';
import { UserSearchFilters } from './user-administration/UserSearchFilters';
import { UserAdministrationErrorState } from './user-administration/UserAdministrationErrorState';
import { useAuditLog } from '@/hooks/power-user/useAuditLog';

interface EditName {
  id: string;
  first: string;
  last: string;
  previousFirst: string | null;
  previousLast: string | null;
}

export function UserAdministrationTab() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<EditName | null>(null);
  const { data, error, isLoading, refetch } = useUserQueries(search.trim(), role, page);
  const client = useQueryClient();
  const { logAction } = useAuditLog();
  const save = useMutation({
    mutationFn: async (name: EditName) => {
      const query = supabase.from('profiles').update({ first_name: name.first.trim(), last_name: name.last.trim() })
        .eq('id', name.id);
      if (name.previousFirst === null) query.is('first_name', null);
      else query.eq('first_name', name.previousFirst);
      if (name.previousLast === null) query.is('last_name', null);
      else query.eq('last_name', name.previousLast);
      const { error } = await query.select('id').single();
      if (error) throw error;
    },
    onSuccess: (_, name) => {
      logAction({ action: 'UPDATE_PROFILE_NAME', resource_type: 'user_profile', resource_id: name.id });
      client.invalidateQueries({ queryKey: ['power-user-administration'] });
      setEdit(null);
    },
  });
  return <section className="space-y-4">
    <h2 className="text-2xl font-bold">User Administration</h2>
    <p>Review assigned roles and edit profile names. Account provisioning and role changes are unavailable here.</p>
    <UserSearchFilters searchTerm={search} roleFilter={role}
      onSearchChange={value => { setSearch(value); setPage(0); }}
      onRoleFilterChange={value => { setRole(value); setPage(0); }} />
    {error && <UserAdministrationErrorState error={error} onRetry={refetch} />}
    {isLoading && <p role="status">Loading profiles…</p>}
    {data && <>
      <div className="overflow-x-auto"><table className="w-full text-left">
        <caption className="sr-only">Account profiles and assigned roles</caption>
        <thead><tr>{['Name', 'Email', 'Roles', 'Status', 'Actions'].map(label =>
          <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody>{data.users.map(user => <tr key={user.id} className="border-t">
          <td className="p-2">{[user.first_name, user.last_name].filter(Boolean).join(' ') || '—'}</td>
          <td className="p-2">{user.email || '—'}</td>
          <td className="p-2">{user.roles.join(', ') || 'No visible assignments'}</td>
          <td className="p-2">{user.status || '—'}</td>
          <td className="p-2"><Button variant="outline" onClick={() => {
            save.reset();
            setEdit({ id: user.id, first: user.first_name ?? '', last: user.last_name ?? '',
              previousFirst: user.first_name, previousLast: user.last_name });
          }}>Edit name</Button></td>
        </tr>)}</tbody>
      </table></div>
      {!data.users.length && <p role="status">No matching profiles.</p>}
      <div className="flex items-center gap-3">
        <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
        <span>Page {page + 1}</span>
        <Button variant="outline" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </>}
    <Dialog open={!!edit} onOpenChange={open => { if (!open && !save.isPending) setEdit(null); }}>
      <DialogContent><DialogHeader><DialogTitle>Edit profile name</DialogTitle>
        <DialogDescription>Save the name displayed in the account directory.</DialogDescription>
      </DialogHeader>
      {edit && <form className="space-y-3" onSubmit={event => { event.preventDefault(); save.mutate(edit); }}>
        <Label htmlFor="profile-first">First name</Label>
        <Input id="profile-first" value={edit.first} onChange={e => setEdit({ ...edit, first: e.target.value })} required />
        <Label htmlFor="profile-last">Last name</Label>
        <Input id="profile-last" value={edit.last} onChange={e => setEdit({ ...edit, last: e.target.value })} required />
        {save.isError && <p role="alert">Could not save this profile. Check your access and refresh the directory.</p>}
        <Button disabled={save.isPending || !edit.first.trim() || !edit.last.trim()}>Save name</Button>
      </form>}
      </DialogContent>
    </Dialog>
  </section>;
}
