import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import KioskPage from '@/pages/KioskPage';
import { createPublicAppointment } from '@/lib/publicQueue';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/publicQueue', () => ({ createPublicAppointment: vi.fn() }));
vi.mock('@/hooks/useAppData', () => ({
  useAppData: () => ({
    isLoading: false,
    locations: [{ id: 'loc', name: 'Test Branch', queue_status: 'open' }],
    services: [{ id: 'svc', location_id: 'loc', name: 'Test Service', duration: 15 }],
  }),
}));
vi.mock('@/components/kiosk/KioskTicketGeneration', () => ({
  KioskTicketGeneration: ({ appointmentId }: { appointmentId: string }) => <div>Ticket: {appointmentId}</div>,
}));

function fillKioskForm() {
  render(<KioskPage />);
  fireEvent.click(screen.getByRole('button', { name: /Test Branch/ }));
  fireEvent.click(screen.getByRole('button', { name: /Test Service/ }));
  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Taylor' } });
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Sample' } });
  fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '5551234567' } });
  return screen.getByRole('button', { name: /generate/i }).closest('form')!;
}

describe('Kiosk walk-in', () => {
  beforeEach(() => {
    vi.mocked(createPublicAppointment).mockReset();
    toast.mockClear();
  });

  it('submits one walk-in and does not reset while it is pending', async () => {
    let resolve!: (result: Awaited<ReturnType<typeof createPublicAppointment>>) => void;
    vi.mocked(createPublicAppointment).mockImplementation(() => new Promise(done => { resolve = done; }));
    const form = fillKioskForm();
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(createPublicAppointment).toHaveBeenCalledTimes(1));
    expect(createPublicAppointment).toHaveBeenCalledWith(expect.objectContaining({
      firstName: 'Taylor', locationId: 'loc', serviceId: 'svc', checkIn: true,
    }));
    expect(screen.getByRole('button', { name: /start over/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /back/i })).toBeDisabled();
    expect(screen.getByRole('status')).toBeInTheDocument();

    await act(async () => {
      resolve({ appointment_id: 'mock-id' } as Awaited<ReturnType<typeof createPublicAppointment>>);
    });
    expect(screen.getByText('Ticket: mock-id')).toBeInTheDocument();
    const startOver = screen.getByRole('button', { name: /start over/i });
    expect(startOver).toBeEnabled();
    fireEvent.click(startOver);
    expect(screen.getByRole('button', { name: /Test Branch/ })).toBeInTheDocument();
    expect(screen.queryByText('Ticket: mock-id')).not.toBeInTheDocument();
  });

  it('allows a retry after a failed request without losing the form', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      vi.mocked(createPublicAppointment)
        .mockRejectedValueOnce(new Error('Service unavailable'))
        .mockResolvedValueOnce({ appointment_id: 'retried-id' } as Awaited<ReturnType<typeof createPublicAppointment>>);
      const form = fillKioskForm();
      await act(async () => { fireEvent.submit(form); });
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
      expect(screen.getByLabelText(/first name/i)).toHaveValue('Taylor');
      expect(screen.getByRole('button', { name: /generate/i })).toBeEnabled();
      await act(async () => { fireEvent.submit(form); });
      await screen.findByText('Ticket: retried-id');
      const [first, retry] = vi.mocked(createPublicAppointment).mock.calls;
      expect(first[0].requestId).toBeTruthy();
      expect(retry[0].requestId).toBe(first[0].requestId);
      expect(screen.getByText('Ticket: retried-id')).toBeInTheDocument();
    } finally {
      log.mockRestore();
    }
  });
});
