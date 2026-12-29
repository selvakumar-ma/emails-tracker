import type { MessageMetadata } from './gmailApi';

export interface MessageRecord {
  gmailMessageId: string;
  threadId: string;
  sender: string;
  senderName: string | null;
  subject: string;
  snippet: string;
  receivedAt: number;
  labelIds: string[];
}

const HIDDEN = ['SPAM', 'TRASH', 'DRAFT', 'CHAT'];

/** Only received mail is kept. Sent mail counts when it also arrived in the inbox. */
export function isReceivedMail(labelIds: string[]): boolean {
  if (labelIds.some((label) => HIDDEN.includes(label))) return false;
  return !labelIds.includes('SENT') || labelIds.includes('INBOX');
}

const truncate = (text: string, length: number): string => Array.from(text).slice(0, length).join('');

/** Decodes RFC 2047 words such as =?UTF-8?B?...?= that some headers still carry. */
export function decodeHeader(value: string): string {
  return value
    .replace(/(\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/gi, (word: string, charset: string, kind: string, text: string) => {
      try {
        const bytes =
          kind.toLowerCase() === 'b'
            ? Buffer.from(text, 'base64')
            : Buffer.from(
                text
                  .replace(/_/g, ' ')
                  .replace(/=([0-9a-f]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))),
                'latin1',
              );
        return new TextDecoder(charset).decode(bytes);
      } catch {
        return word;
      }
    });
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

export function parseMessage(message: MessageMetadata, snippetLength: number): MessageRecord {
  const header = (name: string): string =>
    decodeHeader(message.payload.headers.find((h) => h.name.toLowerCase() === name)?.value ?? '').trim();
  const from = header('from');
  const angled = /^(.*)<([^<>]*)>\s*$/.exec(from);
  const address = (angled?.[2] ?? from).trim().toLowerCase();
  const name = angled?.[1]?.trim().replace(/^"(.*)"$/, '$1') ?? '';
  return {
    gmailMessageId: message.id,
    threadId: message.threadId,
    sender: truncate(address, 320),
    senderName: name ? truncate(name, 200) : null,
    subject: truncate(header('subject'), 500),
    snippet: truncate(message.snippet.replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e] ?? e), snippetLength),
    receivedAt: Number(message.internalDate),
    labelIds: message.labelIds,
  };
}
