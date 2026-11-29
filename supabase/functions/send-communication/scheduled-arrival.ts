import type { AuthContext } from '../_shared/auth.ts';
import QRCode from 'npm:qrcode@1.5.4';
import { sendEmail } from './email-service.ts';

export async function sendArrivalConfirmation(client: AuthContext['supabase'], actor: string,
  appointmentId: unknown, headers: Record<string, string>) {
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });
  if (typeof appointmentId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(appointmentId)) {
    return reply('Invalid appointment', 400);
  }
  // Read through the staff session. Resolve the mailbox from the selected visit.
  const { data: visit, error } = await client.from('appointments')
    .select('customer_id,scheduled_time').eq('id', appointmentId).eq('status', 'scheduled').single();
  if (error || !visit) return reply('Scheduled appointment unavailable', 404);
  const { data: customer } = await client.from('customers').select('email').eq('id', visit.customer_id).single();
  const to = customer?.email?.trim();
  if (!to || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return reply('Email unavailable', 400);

  const { data: receipt, error: receiptError } = await client.rpc('scheduled_arrival_receipt', { p_appointment_id: appointmentId });
  if (receiptError || !receipt) return reply('Scheduled confirmation unavailable', 409);
  const image = await QRCode.toDataURL(receipt, { width: 240, margin: 4 });
  const code = 'APT-' + appointmentId.slice(0, 8).toUpperCase();
  const subject = 'Your scheduled appointment confirmation';
  const message = 'Scheduled time: ' + new Date(visit.scheduled_time).toUTCString() +
    '\nAt your scheduled office, choose scheduled appointment check-in at the kiosk. Scan the attached QR or enter ' + code + '.';
  const result = await sendEmail(to, subject, message, [{ filename: 'appointment-arrival.png', content: image.split(',')[1] }]);
  // The audit entry must not retain a replayable arrival token or confirmation code.
  const { error: logError } = await client.from('customer_communications').insert({
    customer_id: visit.customer_id, staff_id: actor, type: 'email', subject, message: 'Scheduled appointment confirmation',
    status: result.success ? 'sent' : 'failed',
  });
  if (logError) console.error('Could not record scheduled confirmation delivery');
  return Response.json(result, { status: result.success ? 200 : 502, headers });
}
