import fs from 'node:fs';
import { config, isGmailConfigured } from '../config.js';
import { createHttpError } from '../utils/helpers.js';

export interface GmailSendPayload {
  to: string;
  subject: string;
  body: string;
  attachmentPath?: string | null;
  attachmentName?: string | null;
}

export interface GmailSendResult {
  messageId: string;
  provider: 'gmail';
}

function getGmailStatusDetails() {
  return {
    configured: isGmailConfigured(),
    senderEmail: config.gmail.senderEmail || null,
    missing: [
      !config.gmail.clientId ? 'GMAIL_CLIENT_ID' : null,
      !config.gmail.clientSecret ? 'GMAIL_CLIENT_SECRET' : null,
      !config.gmail.refreshToken ? 'GMAIL_REFRESH_TOKEN' : null,
      !config.gmail.senderEmail ? 'GMAIL_SENDER_EMAIL' : null,
    ].filter(Boolean) as string[],
  };
}

async function fetchAccessToken(): Promise<string> {
  const params = new URLSearchParams({
    client_id: config.gmail.clientId,
    client_secret: config.gmail.clientSecret,
    refresh_token: config.gmail.refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gmail OAuth token exchange failed (${res.status}): ${text.slice(0, 180)}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Gmail OAuth response did not include an access_token.');
  }
  return data.access_token;
}

function buildRawMimeMessage(payload: GmailSendPayload): string {
  const from = config.gmail.senderEmail;
  const boundary = `exportbuyer_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const hasAttachment =
    payload.attachmentPath && payload.attachmentName && fs.existsSync(payload.attachmentPath);

  if (!hasAttachment) {
    const raw = [
      `From: ${from}`,
      `To: ${payload.to}`,
      `Subject: =?UTF-8?B?${Buffer.from(payload.subject, 'utf8').toString('base64')}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(payload.body, 'utf8').toString('base64'),
    ].join('\r\n');
    return Buffer.from(raw, 'utf8').toString('base64url');
  }

  const fileBytes = fs.readFileSync(payload.attachmentPath!);
  const safeName = (payload.attachmentName || 'presentation.pdf').replace(/["\r\n]/g, '');
  const raw = [
    `From: ${from}`,
    `To: ${payload.to}`,
    `Subject: =?UTF-8?B?${Buffer.from(payload.subject, 'utf8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(payload.body, 'utf8').toString('base64'),
    '',
    `--${boundary}`,
    `Content-Type: application/pdf; name="${safeName}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${safeName}"`,
    '',
    fileBytes.toString('base64'),
    `--${boundary}--`,
  ].join('\r\n');

  return Buffer.from(raw, 'utf8').toString('base64url');
}

/**
 * Sends an email strictly via Gmail API OAuth2.
 * NEVER simulates successful delivery when Gmail is not configured.
 */
export async function sendViaGmail(payload: GmailSendPayload): Promise<GmailSendResult> {
  const status = getGmailStatusDetails();
  if (!status.configured) {
    throw createHttpError(
      `Gmail API is not connected (missing: ${status.missing.join(', ')}). Configure OAuth credentials in .env to send live emails, or save this message as a Draft.`,
      412,
      'GMAIL_NOT_CONFIGURED'
    );
  }

  const accessToken = await fetchAccessToken();
  const raw = buildRawMimeMessage(payload);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gmail API send failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: string };
  return {
    messageId: data.id || `gmail-${Date.now()}`,
    provider: 'gmail',
  };
}

export async function testGmailConnection(): Promise<{
  connected: boolean;
  message: string;
  missing: string[];
}> {
  const status = getGmailStatusDetails();
  if (!status.configured) {
    return {
      connected: false,
      message: `Gmail is not configured. Missing environment variables: ${status.missing.join(', ')}.`,
      missing: status.missing,
    };
  }
  try {
    const token = await fetchAccessToken();
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return {
        connected: false,
        message: `Gmail profile check failed (${res.status}). Check OAuth scopes and refresh token.`,
        missing: [],
      };
    }
    const profile = (await res.json()) as { emailAddress?: string };
    return {
      connected: true,
      message: `Connected to Gmail account ${profile.emailAddress || status.senderEmail}.`,
      missing: [],
    };
  } catch (err: unknown) {
    return {
      connected: false,
      message: `Gmail connection error: ${(err as Error).message}`,
      missing: [],
    };
  }
}

export { getGmailStatusDetails };
