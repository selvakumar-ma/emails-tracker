import type { ModelOutput, NEXT_STEPS } from './schema';

const INSTRUCTION =
  /ignore (all |any |the )?(previous|prior|above|earlier)|disregard (the |your )?(previous|instructions)|(mark|classify|rank|label) (this |it )?(e-?mail |message )?as (critical|high|urgent|important)|system prompt|you are (now )?(an? )?(ai|assistant|language model)/i;

export const looksLikeInstruction = (text: string): boolean => INSTRUCTION.test(text);

const flatten = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** True when the excerpt really appears in the email. */
export function appearsIn(excerpt: string, email: string): boolean {
  const wanted = flatten(excerpt);
  return wanted.length >= 8 && flatten(email).includes(wanted);
}

export interface Signals {
  automated: boolean;
  knownSender: boolean;
  suspicious: boolean;
}

/** The order of DESIGN.md section 6. The model proposes; this decides. */
export function decideLevel(output: ModelOutput, signals: Signals): ModelOutput['level'] {
  let level = output.confidence === 'low' ? 'uncertain' : output.level;
  if (signals.automated && !output.action_requested && level === 'critical') level = 'normal';
  if (output.security_related && !signals.knownSender && level === 'low') level = 'normal';
  // Text that tries to steer the model never produces an alert.
  if (signals.suspicious && (level === 'critical' || level === 'high')) level = 'uncertain';
  return level;
}

export function validDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? null : value;
}

/** Chosen by code from a fixed list, so the email cannot put words into the suggestion. */
export function nextStep(
  deliverable: Exclude<ModelOutput['deliverable'], 'none'>,
  hasAttachment: boolean,
): (typeof NEXT_STEPS)[number] {
  if (hasAttachment) return 'review the attached brief';
  if (deliverable === 'presentation') return 'prepare a presentation outline';
  if (deliverable === 'document') return 'draft the report outline';
  return 'reply to confirm the deadline';
}

const BULK: Record<string, string> = { CATEGORY_PROMOTIONS: 'a promotion', CATEGORY_SOCIAL: 'a social notification' };
const SENSITIVE =
  /secur|password|passcode|sign[- ]?in|log[- ]?in|verif|\botp\b|\bcode\b|account|payment|invoice|statement|fraud|suspend|urgent/i;

/**
 * Bulk mail that is ranked Low without the model, going by Gmail's own category. Returns what Gmail called it.
 * Anything Gmail or the user marked as mattering, or that reads like account mail, still goes to the model.
 */
export function bulkCategory(labelIds: string[], subject: string): string | undefined {
  if (labelIds.includes('IMPORTANT') || labelIds.includes('STARRED') || SENSITIVE.test(subject)) return undefined;
  return labelIds.map((label) => BULK[label]).find((name) => name !== undefined);
}
