import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from './test-utils';
import CustomerPage from '../pages/CustomerPage';
import { useServices } from '@/hooks/appointment-form/useServices';

vi.mock('../context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ user: null, role: null }),
  useMinimalAuth: () => ({ user: null, role: null }),
}));

vi.mock('@/hooks/appointment-form/useLocations', () => ({
  useLocations: () => ({ data: [{id: 'office', name: 'Synthetic office'}], isLoading: false }),
}));
vi.mock('@/hooks/appointment-form/useServices', () => ({
  useServices: vi.fn(() => ({ data: [{id: 'service', name: 'Short visit', duration: 8}], isLoading: false })),
}));
vi.mock('@/hooks/useVisitorServiceText', () => ({ useVisitorServiceText: () => () => undefined }));

describe('CustomerPage', () => {
  it('renders a review before booking without promising a follow-up', () => {
    renderWithProviders(<CustomerPage />);
    expect(screen.getByRole('heading', {name: 'Book an Appointment'})).toBeInTheDocument();
    expect(screen.getByRole('region', {name: 'Your visit'})).toHaveTextContent('save the code');
    expect(screen.queryByText(/1 business day/i)).not.toBeInTheDocument();
    const submit = screen.getByRole('button', {name: 'Submit Appointment Request'});
    fireEvent.click(submit);
    const firstName = screen.getByLabelText(/First Name/);
    expect(firstName).toHaveFocus();
    expect(firstName).toHaveAccessibleDescription('First name is required');
    fireEvent.change(firstName, {target: {value: 'Example'}});
    expect(screen.queryByText('First name is required')).not.toBeInTheDocument();
  });

  it('offers recovery instead of accepting a booking with an empty catalog', () => {
    vi.mocked(useServices).mockReturnValueOnce({data: [], isLoading: false, error: null});
    renderWithProviders(<CustomerPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('No services');
    expect(screen.getByRole('button', {name: 'Retry'})).toBeEnabled();
    expect(screen.queryByRole('button', {name: 'Submit Appointment Request'})).not.toBeInTheDocument();
  });
});
