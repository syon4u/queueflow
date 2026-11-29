
import { Resend } from "npm:resend@2.0.0";
import { CommunicationResult } from './types.ts';

export const sendEmail = async (to: string, subject: string, message: string,
  attachments?: Array<{ filename: string; content: string }>): Promise<CommunicationResult> => {
  try {
    const key = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('QUEUEFLOW_EMAIL_FROM');
    if (!key || !from) return { success: false, method: 'email', error: 'Email delivery is not configured' };
    const { data, error } = await new Resend(key).emails.send({
      from, to: [to], subject: subject || 'Appointment update', text: message, ...(attachments && { attachments }),
    });
    if (error || !data?.id) return { success: false, method: 'email', error: 'Email provider declined delivery' };
    return { success: true, method: 'email', id: data.id };
  } catch (error) {
    console.error('Error sending email:', error);
    return { success: false, method: 'email', error: error.message };
  }
};
