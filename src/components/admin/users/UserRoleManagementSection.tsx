
import React from 'react';
import { Shield } from 'lucide-react';
import { UsersTable } from './UsersTable';
import { UserSearchBox } from './UserSearchBox';
import type { UserData } from '@/hooks/admin/use-user-management';

interface UserRoleManagementSectionProps {
  users: UserData[];
  usersLoading: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  userStats: {
    total: number;
  };
}

export const UserRoleManagementSection: React.FC<UserRoleManagementSectionProps> = ({
  users,
  usersLoading,
  searchQuery,
  setSearchQuery,
  userStats
}) => {
  return (
    <div className="space-y-6 mt-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Account Roles</h2>
          <p className="text-sm text-gray-500">
            Review the roles assigned to each account.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-gray-500 flex items-center">
            <Shield className="h-4 w-4 mr-1" />
            <span className="text-sm">{userStats.total} users</span>
          </div>
        </div>
      </div>

      <div className="mb-6">
        <UserSearchBox 
          value={searchQuery} 
          onChange={setSearchQuery}
        />
      </div>

      <UsersTable 
        users={users} 
        isLoading={usersLoading}
      />
    </div>
  );
};
