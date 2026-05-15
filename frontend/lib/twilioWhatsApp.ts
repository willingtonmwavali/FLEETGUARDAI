export type TwilioWhatsAppResult = {
  messageSid?: string;
  status?: string;
  to: string;
};

export function normalizeKenyanPhone(value: string) {
  const rawValue = value.replace(/^whatsapp:/i, '').trim();
  const compact = rawValue.replace(/[\s().-]/g, '');

  if (/^\+254\d{9}$/.test(compact)) return compact;
  if (/^254\d{9}$/.test(compact)) return `+${compact}`;
  if (/^0\d{9}$/.test(compact)) return `+254${compact.slice(1)}`;
  if (/^7\d{8}$/.test(compact) || /^1\d{8}$/.test(compact)) return `+254${compact}`;
  if (/^\+\d{8,15}$/.test(compact)) return compact;

  return '';
}

export function formatWhatsAppAddress(value: string) {
  const phone = normalizeKenyanPhone(value);
  return phone ? `whatsapp:${phone}` : '';
}

export function getTwilioWhatsAppEnv() {
  return {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    whatsappFrom: process.env.TWILIO_WHATSAPP_FROM || '',
  };
}

export async function sendTwilioWhatsAppMessage(input: {
  recipientPhone: string;
  message: string;
}): Promise<TwilioWhatsAppResult> {
  const env = getTwilioWhatsAppEnv();
  const from = env.whatsappFrom.startsWith('whatsapp:')
    ? env.whatsappFrom
    : formatWhatsAppAddress(env.whatsappFrom);
  const to = formatWhatsAppAddress(input.recipientPhone);
  const message = input.message.trim();

  if (!env.accountSid || !env.authToken || !env.whatsappFrom) {
    throw new Error('Twilio environment variables are missing.');
  }

  if (!to) {
    throw new Error('Recipient phone is invalid. Use a WhatsApp-capable number like +254712345678.');
  }

  if (!from) {
    throw new Error('TWILIO_WHATSAPP_FROM is invalid. Use whatsapp:+14155238886 or a WhatsApp-enabled Twilio sender.');
  }

  if (!message) {
    throw new Error('Message is required.');
  }

  const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(env.accountSid)}/Messages.json`;
  const body = new URLSearchParams({
    From: from,
    To: to,
    Body: message,
  });
  const response = await fetch(twilioUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.accountSid}:${env.authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    cache: 'no-store',
  });
  const responseText = await response.text();
  let twilioResult: Record<string, unknown> = {};

  try {
    twilioResult = responseText ? JSON.parse(responseText) : {};
  } catch {
    twilioResult = { raw: responseText };
  }

  if (!response.ok) {
    throw new Error(
      typeof twilioResult.message === 'string'
        ? twilioResult.message
        : `Twilio API failed with ${response.status} ${response.statusText}.`
    );
  }

  return {
    messageSid: typeof twilioResult.sid === 'string' ? twilioResult.sid : undefined,
    status: typeof twilioResult.status === 'string' ? twilioResult.status : undefined,
    to,
  };
}
