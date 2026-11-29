import { useRef } from 'react';
import { createPublicAppointment, type CreatePublicAppointmentInput, type PublicAppointment } from '@/lib/publicQueue';

function randomKey() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Kiosks on local HTTP still have getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function keyFor(storageKey: string, signature: string) {
  if (!crypto.subtle) return randomKey();
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature));
  const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (saved?.digest === digest && typeof saved.id === 'string') return saved.id as string;
    const id = randomKey();
    sessionStorage.setItem(storageKey, JSON.stringify({ digest, id }));
    return id;
  } catch {
    return randomKey();
  }
}

interface BookingAttempt<Result> {
  signature: string;
  key: Promise<string>;
  inFlight?: Promise<Result>;
}

// Persist only a digest and an opaque key. A tab can recover a committed
// request after a lost response, including after reloading and re-entering it.
export function useRetryableBooking<Input, Result>(flow: string, create: (input: Input, id: string) => Promise<Result>) {
  const pending = useRef<BookingAttempt<Result>>();
  const storageKey = `queueflow:pending:${flow}`;

  function reset() {
    pending.current = undefined;
    try { sessionStorage.removeItem(storageKey); } catch { /* storage unavailable */ }
  }

  function submit(input: Input) {
    const signature = JSON.stringify(input);
    if (pending.current?.signature !== signature) {
      pending.current = { signature, key: keyFor(storageKey, signature) };
    }
    const attempt = pending.current;
    if (!attempt.inFlight) {
      attempt.inFlight = attempt.key
        .then(requestId => create(input, requestId))
        .then(appointment => {
          if (pending.current === attempt) reset();
          return appointment;
        })
        .finally(() => { attempt.inFlight = undefined; });
    }
    return attempt.inFlight;
  }

  return { submit, reset };
}

export function useBookingRequest(flow: 'booking' | 'kiosk' | 'virtual') {
  return useRetryableBooking<CreatePublicAppointmentInput, PublicAppointment>(flow,
    (input, requestId) => createPublicAppointment({ ...input, requestId }));
}
