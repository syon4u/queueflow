
import { CommunicationResult } from './types.ts';

export const sendSMS = async (to: string, message: string): Promise<CommunicationResult> => {
  const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
  const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
  const twilioPhoneNumber = Deno.env.get('TWILIO_PHONE_NUMBER');

  if (!accountSid || !authToken || !twilioPhoneNumber) {
    return { success: false, method: 'sms', error: 'Twilio credentials not configured' };
  }

  try {
    // Clean the phone number to ensure it's in the correct format
    const cleanedPhoneNumber = to.replace(/\D/g, '');
    const formattedPhoneNumber = cleanedPhoneNumber.startsWith('1') 
      ? `+${cleanedPhoneNumber}` 
      : `+1${cleanedPhoneNumber}`;


    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    
    const body = new URLSearchParams({
      To: formattedPhoneNumber,
      From: twilioPhoneNumber,
      Body: message
    });

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${btoa(`${accountSid}:${authToken}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      return { success: false, method: 'sms', error: 'SMS provider declined delivery' };
    }

    const data = await response.json();
    return { success: true, method: 'sms', id: data.sid };

  } catch (error) {
    return { success: false, method: 'sms', error: error.message };
  }
};
