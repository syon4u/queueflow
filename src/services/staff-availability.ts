
import { supabase } from '@/integrations/supabase/client';
import { StaffAvailability } from '@/types/break-management';
import { mapStatusToUnionType } from '@/utils/status-mapping';

// Intersect the existing role-filtered directory with shift rows visible to
// this caller. Batch IDs to stay within PostgREST request URL limits.
export async function visibleStaffShifts(excludeId?: string) {
  let roster = supabase.from('user_profiles').select('id').in('role', ['staff', 'admin']);
  if (excludeId) roster = roster.neq('id', excludeId);
  const { data, error } = await roster;
  if (error) throw error;
  const ids = [...new Set((data ?? []).flatMap(row => row.id ? [row.id] : []))];
  const staff: {id: string; first_name: string | null; last_name: string | null; availability_status: string | null}[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const result = await supabase.from('profiles').select('id,first_name,last_name,availability_status')
      .in('id', ids.slice(offset, offset + 100));
    if (result.error) throw result.error;
    staff.push(...result.data);
  }
  return staff;
}

export const checkStaffAvailability = async (currentUserId?: string): Promise<StaffAvailability[]> => {
  if (!currentUserId) return [];
  const profiles = await visibleStaffShifts(currentUserId);

  // Get current workload for each staff member
  const staffWithWorkload = await Promise.all(
    profiles.map(async (s) => {
      const { data: workload, error } = await supabase
        .from('appointments')
        .select('id')
        .eq('staff_id', s.id)
        .in('status', ['checked_in', 'in_progress']);

      if (error) throw error;
      const mappedStatus = mapStatusToUnionType(s.availability_status);

      return {
        staffId: s.id,
        name: `${s.first_name} ${s.last_name}`,
        currentWorkload: workload?.length || 0,
        status: mappedStatus,
        canCover: mappedStatus === 'available' && (workload?.length || 0) < 3
      };
    })
  );

  return staffWithWorkload;
};
