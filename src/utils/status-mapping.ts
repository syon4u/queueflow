
export const mapStatusToUnionType = (status: string | null | undefined): 'available' | 'busy' | 'break' | 'offline' => {
  switch (status) {
    case 'available':
      return 'available';
    case 'in_meeting':
    case 'busy':
      return 'busy';
    case 'on_break':
    case 'break':
      return 'break';
    case 'offline':
    case 'inactive':
      return 'offline';
    default:
      return 'offline';
  }
};
