import { Plant, WeatherAlert } from '../types';

export interface GmailProfile {
  emailAddress: string;
  messagesTotal?: number;
  threadsTotal?: number;
  historyId?: string;
}

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    size?: number;
    data?: string;
    attachmentId?: string;
  };
  parts?: GmailMessagePart[];
}

export interface GmailRawMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  sizeEstimate?: number;
  payload?: GmailMessagePart;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  internalDateMs: number;
  snippet: string;
  labelIds: string[];
  isUnread: boolean;
  isStarred: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  textBody: string;
  htmlBody: string;
}

export type GmailMailboxTab = 'INBOX' | 'SENT' | 'DRAFT' | 'STARRED';

export class GmailApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number, isAuthError = false) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

async function handleGmailResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Gmail API request failed (${res.status})`;
    let reason = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || detail;
      reason = errJson?.error?.errors?.[0]?.reason || '';
    } catch {
      // keep default
    }
    const isAuthError =
      res.status === 401 ||
      (res.status === 403 &&
        (reason === 'insufficientPermissions' ||
          detail.toLowerCase().includes('insufficient') ||
          detail.toLowerCase().includes('invalid credentials')));
    throw new GmailApiError(detail, res.status, isAuthError);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function decodeBase64UrlUtf8(base64Url: string): string {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLength);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeRfc2047Utf8(text: string): string {
  // Encode non-ASCII header values safely per RFC 2047
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function getHeader(headers: GmailHeader[] | undefined, key: string): string {
  if (!headers) return '';
  const match = headers.find(h => h.name.toLowerCase() === key.toLowerCase());
  return match?.value || '';
}

function extractBodyParts(part?: GmailMessagePart): { text: string; html: string } {
  if (!part) return { text: '', html: '' };
  let text = '';
  let html = '';

  if (part.mimeType === 'text/plain' && part.body?.data) {
    text = decodeBase64UrlUtf8(part.body.data);
  } else if (part.mimeType === 'text/html' && part.body?.data) {
    html = decodeBase64UrlUtf8(part.body.data);
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const nested = extractBodyParts(child);
      if (!text && nested.text) text = nested.text;
      if (!html && nested.html) html = nested.html;
    }
  }

  return { text, html };
}

function mapRawToSummary(msg: GmailRawMessage): GmailMessageSummary {
  const headers = msg.payload?.headers;
  const labelIds = msg.labelIds || [];
  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: getHeader(headers, 'Subject') || '(No Subject)',
    from: getHeader(headers, 'From') || 'Unknown',
    to: getHeader(headers, 'To') || '',
    date: getHeader(headers, 'Date') || '',
    internalDateMs: Number(msg.internalDate || 0),
    snippet: msg.snippet || '',
    labelIds,
    isUnread: labelIds.includes('UNREAD'),
    isStarred: labelIds.includes('STARRED'),
  };
}

export async function getGmailProfile(accessToken: string): Promise<GmailProfile> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleGmailResponse<GmailProfile>(res);
}

export async function listGmailMessages(
  accessToken: string,
  options: {
    mailbox?: GmailMailboxTab;
    query?: string;
    maxResults?: number;
    pageToken?: string;
  } = {}
): Promise<{ messages: GmailMessageSummary[]; nextPageToken?: string }> {
  const { mailbox = 'INBOX', query = '', maxResults = 20, pageToken } = options;

  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });

  if (mailbox && !query.trim()) {
    params.append('labelIds', mailbox);
  }
  if (query.trim()) {
    params.set('q', query.trim());
  }
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const listData = await handleGmailResponse<{
    messages?: { id: string; threadId: string }[];
    nextPageToken?: string;
  }>(listRes);

  const stubs = listData.messages || [];
  if (stubs.length === 0) {
    return { messages: [], nextPageToken: listData.nextPageToken };
  }

  const metaParams = new URLSearchParams({ format: 'metadata' });
  ['Subject', 'From', 'To', 'Date'].forEach(h => metaParams.append('metadataHeaders', h));

  const detailed = await Promise.all(
    stubs.map(async stub => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          stub.id
        )}?${metaParams.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      const raw = await handleGmailResponse<GmailRawMessage>(msgRes);
      return mapRawToSummary(raw);
    })
  );

  return { messages: detailed, nextPageToken: listData.nextPageToken };
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}?format=full`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const raw = await handleGmailResponse<GmailRawMessage>(res);
  const summary = mapRawToSummary(raw);
  const { text, html } = extractBodyParts(raw.payload);

  // Clean fallback text if email only had HTML
  const plainFallback =
    text ||
    (html
      ? html
          .replace(/<style[\s\S]*?<\/style>/gi, '')
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/p>/gi, '\n\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim()
      : summary.snippet);

  return {
    ...summary,
    textBody: plainFallback,
    htmlBody: html,
  };
}

export function buildRawRfc2822Email(input: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): string {
  const lines = [
    `To: ${input.to.trim()}`,
    `Subject: ${encodeRfc2047Utf8(input.subject.trim())}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];
  if (input.inReplyTo) {
    lines.push(`In-Reply-To: ${input.inReplyTo}`);
  }
  lines.push('', input.body);
  return encodeBase64UrlUtf8(lines.join('\r\n'));
}

export async function sendGmailMessage(
  accessToken: string,
  input: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
  }
): Promise<GmailRawMessage> {
  const raw = buildRawRfc2822Email({
    to: input.to,
    subject: input.subject,
    body: input.body,
  });
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw,
      ...(input.threadId ? { threadId: input.threadId } : {}),
    }),
  });
  return handleGmailResponse<GmailRawMessage>(res);
}

export async function createGmailDraft(
  accessToken: string,
  input: {
    to: string;
    subject: string;
    body: string;
  }
): Promise<{ id: string }> {
  const raw = buildRawRfc2822Email(input);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: { raw },
    }),
  });
  return handleGmailResponse<{ id: string }>(res);
}

export async function trashGmailMessage(accessToken: string, messageId: string): Promise<void> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleGmailResponse<GmailRawMessage>(res);
}

export async function deleteGmailMessagePermanently(
  accessToken: string,
  messageId: string
): Promise<void> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleGmailResponse<Record<string, never>>(res);
}

export function buildGardenDigestEmail(
  plants: Plant[],
  weatherAlerts: WeatherAlert[],
  farmName: string
): { subject: string; body: string } {
  const todayStr = new Date().toLocaleDateString();
  const plantsNeedingWater = plants.filter(p => {
    const last = new Date(p.lastWatered).getTime();
    return (Date.now() - last) / (1000 * 3600) >= p.wateringFrequencyDays * 24;
  });

  const lines: string[] = [
    `Garden Care Digest - ${farmName} (${todayStr})`,
    '',
    `Total Plants: ${plants.length}`,
    `Plants Needing Water Today: ${plantsNeedingWater.length}`,
  ];

  if (plantsNeedingWater.length > 0) {
    lines.push('', '--- Watering Queue ---');
    plantsNeedingWater.forEach(p => {
      lines.push(
        `• ${p.name} (${p.location || farmName}) — Health: ${p.healthScore}%, Soil Moisture: ${
          p.soilMoisturePercent ?? 50
        }%`
      );
    });
  }

  if (weatherAlerts.length > 0) {
    lines.push('', '--- Active Weather Alerts ---');
    weatherAlerts.forEach(a => {
      lines.push(`• [${a.level.toUpperCase()}] ${a.title}: ${a.recommendedAction}`);
    });
  }

  lines.push('', '--- Full Plant Health Snapshot ---');
  plants.forEach(p => {
    lines.push(
      `• ${p.name}: ${p.healthScore}% health, watered every ${p.wateringFrequencyDays} day(s)`
    );
  });

  return {
    subject: `[Garden Digest] ${farmName} - ${todayStr}`,
    body: lines.join('\n'),
  };
}
