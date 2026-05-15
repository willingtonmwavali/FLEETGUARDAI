import { NextRequest } from 'next/server';
import { getSupabaseConfig, isSupabaseConfigured } from '../../../../lib/supabaseClient';
import { formatWhatsAppAddress, getTwilioWhatsAppEnv, sendTwilioWhatsAppMessage } from '../../../../lib/twilioWhatsApp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type SendWhatsAppPayload = {
  vehicleId?: string | number;
  recipientPhone?: string;
  message?: string;
};

function isDevelopment() {
  return process.env.NODE_ENV !== 'production';
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function logSend(message: string, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  const env = getTwilioWhatsAppEnv();
  console.info('[FleetGuardAI WhatsApp Send]', message, {
    env: {
      accountSidLoaded: Boolean(env.accountSid),
      authTokenLoaded: Boolean(env.authToken),
      whatsappFromLoaded: Boolean(env.whatsappFrom),
    },
    ...(details || {}),
  });
}

function logSendError(message: string, error: unknown, details?: Record<string, unknown>) {
  if (!isDevelopment()) return;

  console.error('[FleetGuardAI WhatsApp Send]', message, {
    error: error instanceof Error ? error.message : String(error),
    ...(details || {}),
  });
}

async function verifyAuthenticatedRequest(request: NextRequest) {
  if (!isSupabaseConfigured()) return { ok: true };

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return { ok: false, error: 'Authentication required to send WhatsApp alerts.' };
  }

  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    return { ok: false, error: 'Invalid or expired session.' };
  }

  return { ok: true };
}

async function readPayload(request: NextRequest): Promise<SendWhatsAppPayload> {
  try {
    return (await request.json()) as SendWhatsAppPayload;
  } catch {
    return {};
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifyAuthenticatedRequest(request);
  if (!auth.ok) {
    return jsonResponse({ success: false, error: auth.error }, 401);
  }

  const payload = await readPayload(request);
  const env = getTwilioWhatsAppEnv();
  const from = env.whatsappFrom.startsWith('whatsapp:')
    ? env.whatsappFrom
    : formatWhatsAppAddress(env.whatsappFrom);
  const to = formatWhatsAppAddress(String(payload.recipientPhone || ''));
  const message = String(payload.message || '').trim();

  logSend('Outbound WhatsApp request received.', {
    vehicleId: payload.vehicleId,
    recipientLoaded: Boolean(payload.recipientPhone),
    messageLength: message.length,
  });

  if (!env.accountSid || !env.authToken || !env.whatsappFrom) {
    return jsonResponse({ success: false, error: 'Twilio environment variables are missing.' }, 500);
  }

  if (!to) {
    return jsonResponse({ success: false, error: 'Recipient phone is invalid. Use a WhatsApp-capable number like +254712345678.' }, 400);
  }

  if (!from) {
    return jsonResponse({ success: false, error: 'TWILIO_WHATSAPP_FROM is invalid. Use whatsapp:+14155238886 or a WhatsApp-enabled Twilio sender.' }, 500);
  }

  if (!message) {
    return jsonResponse({ success: false, error: 'Message is required.' }, 400);
  }

  try {
    const twilioResult = await sendTwilioWhatsAppMessage({
      recipientPhone: String(payload.recipientPhone || ''),
      message,
    });

    logSend('Twilio accepted outbound WhatsApp message.', {
      vehicleId: payload.vehicleId,
      messageSid: twilioResult.messageSid,
      twilioStatus: twilioResult.status,
      to,
    });

    return jsonResponse({
      success: true,
      messageSid: twilioResult.messageSid,
      status: twilioResult.status,
      to,
    });
  } catch (error) {
    logSendError('Twilio network request failed.', error, {
      vehicleId: payload.vehicleId,
      to,
    });

    return jsonResponse({
      success: false,
      error: error instanceof Error ? error.message : 'Twilio request failed.',
    }, 502);
  }
}
