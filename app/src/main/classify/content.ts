import type { FullMessage, MessagePart } from '../sync/gmailApi';

export const MAX_BODY = 3000;

export interface EmailContent {
  body: string;
  recipientRole: 'to' | 'cc' | 'other';
  automated: boolean;
  attachments: string[];
}

function collect(part: MessagePart, found: { plain: string[]; html: string[]; files: string[] }, depth = 0): void {
  if (depth > 10) return;
  if (part.filename) found.files.push(part.filename.slice(0, 120)); // names only; never opened
  else if (part.body?.data && (part.mimeType === 'text/plain' || part.mimeType === 'text/html')) {
    const text = Buffer.from(part.body.data, 'base64url').toString('utf8');
    found[part.mimeType === 'text/plain' ? 'plain' : 'html'].push(text);
  }
  for (const child of part.parts ?? []) collect(child, found, depth + 1);
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

/** Turns HTML into plain text. The result is only read by the model, never rendered. */
export function htmlToText(html: string): string {
  return html
    .slice(0, 200_000)
    .replace(/<(style|script|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n')
    .replace(/<[^<>]*>/g, ' ')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (whole, name: string) => ENTITIES[name] ?? whole);
}

/** Drops quoted replies and the signature, then limits the length. */
export function trimBody(text: string): string {
  const lines: string[] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (/^-- ?$/.test(line) || /^On .{5,200} wrote:\s*$/.test(line) || /^-+ ?Original Message ?-+/i.test(line)) break;
    if (!line.startsWith('>')) lines.push(line.replace(/(?:\s|\u200b|\u200c|\u200d|\u034f)+/g, ' ').trim());
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_BODY);
}

export function readContent(message: FullMessage, ownAddress: string): EmailContent {
  const found = { plain: [] as string[], html: [] as string[], files: [] as string[] };
  collect(message.payload, found);
  const header = (name: string): string =>
    (message.payload.headers ?? []).find((h) => h.name.toLowerCase() === name)?.value.toLowerCase() ?? '';
  const text = found.plain.join('\n').trim() || htmlToText(found.html.join('\n'));
  return {
    body: trimBody(text),
    recipientRole: header('to').includes(ownAddress) ? 'to' : header('cc').includes(ownAddress) ? 'cc' : 'other',
    automated:
      header('list-unsubscribe') !== '' ||
      /bulk|list|junk/.test(header('precedence')) ||
      !['', 'no'].includes(header('auto-submitted')) ||
      /\b(no-?reply|do-?not-?reply|notifications?|mailer-daemon)\b[^@]*@/.test(header('from')),
    attachments: found.files.slice(0, 10),
  };
}
