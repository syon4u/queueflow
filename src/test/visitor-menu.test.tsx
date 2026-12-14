import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './test-utils';
import SiteHeader from '@/components/layout/SiteHeader';
import type { UserRoleType } from '@/types/auth';

const identity = vi.hoisted(() => ({ roles: [] as UserRoleType[] }));
vi.mock('@/context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    user: identity.roles.length ? { id: 'synthetic' } : null,
    roles: identity.roles,
    role: identity.roles[0],
    loading: false,
  }),
}));

describe('Visitor menu', () => {
  it.each<[UserRoleType[], string[]]>([
    [[], ['/auth']],
    [['customer'], ['/profile']],
    [['manager'], ['/profile', '/performance-report']],
    [['power_user'], ['/profile', '/power-user', '/performance-report']],
    [['customer', 'staff'], ['/profile', '/staff', '/performance-report']],
    [['staff', 'power_user'], ['/profile', '/staff', '/power-user', '/performance-report']],
    [['admin'], ['/profile', '/staff', '/power-user', '/admin', '/performance-report']],
  ])('shows the visitor routes and matching destinations for %j', async (roles, destinations) => {
    identity.roles = roles;
    const user = userEvent.setup();
    renderWithProviders(<SiteHeader />, {route: '/customer'});
    await user.click(screen.getByRole('button', {name: 'Menu'}));
    const menu = within(await screen.findByRole('dialog'));
    expect(menu.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual([
      '/customer', '/check-in', '/status', '/appointment-lookup', ...destinations,
    ]);
    expect(menu.getByRole('link', {current: 'page'})).toHaveAttribute('href', '/customer');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', {name: 'Menu'})).toHaveFocus();
  });
});
