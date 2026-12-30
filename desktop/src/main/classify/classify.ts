import { applyEffect, senderEffect } from '../../../../core/items/preferences';
import type { Db } from '../../../../core/storage/database';
import { recordAudit } from '../../../../core/storage/audit';
import type { LocalModel, ModelProvider } from './ollama';
import { PROMPT_VERSION, SYSTEM_PROMPT, userPrompt, type PromptInput } from './prompt';
import { appearsIn, decideLevel, looksLikeInstruction, nextStep, validDate } from './rules';
import { modelOutput, type ModelOutput } from './schema';

async function ask(provider: ModelProvider, model: string, prompt: string): Promise<ModelOutput | undefined> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await provider.generate(model, SYSTEM_PROMPT, prompt);
    try {
      return modelOutput.parse(JSON.parse(text));
    } catch {
      // one retry, then the message is stored as uncertain
    }
  }
  return undefined;
}

const clip = (text: string, length: number): string => Array.from(text.trim()).slice(0, length).join('');

export interface Target extends PromptInput {
  id: number;
  gmailMessageId: string;
}

/** Stores Low for bulk mail, unless the user has a rule for the sender. Its body is never fetched. */
export function classifyBulk(
  db: Db,
  model: LocalModel,
  email: { id: number; gmailMessageId: string; sender: string },
  category: string,
  now = Date.now(),
): void {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO classifications (message_id, level, confidence, rationale, due_basis, action_requested,
         security_related, model_version, prompt_version, created_at)
       VALUES (?, ?, 'medium', ?, 'none', 0, 0, ?, ?, ?)`,
    ).run(email.id, applyEffect('low', senderEffect(db, email.sender)), `Gmail filed this as ${category}. The model did not read it.`, model.version, PROMPT_VERSION, now);
    recordAudit(
      db,
      {
        actor: 'system',
        eventType: 'classified',
        reason: 'gmail_category',
        messageId: email.gmailMessageId,
        modelVersion: model.version,
      },
      now,
    );
  })();
}

/** Ranks one email and stores the result. The body is used here and then discarded. */
export async function classifyMessage(
  db: Db,
  provider: ModelProvider,
  model: LocalModel,
  email: Target,
  timeZone: string,
  stillWanted: () => boolean,
  now = Date.now(),
): Promise<void> {
  const output = await ask(provider, model.name, userPrompt(email, timeZone));
  if (!stillWanted()) return;
  const text = `${email.subject}\n${email.body}`;
  const suspicious = looksLikeInstruction(text);
  const due = output && output.due_basis !== 'none' ? validDate(output.due_date) : null;
  const evidence = output && appearsIn(output.evidence_span, text) ? clip(output.evidence_span, 200) : null;
  const deliverable = output && output.deliverable !== 'none' ? output.deliverable : undefined;
  const cited = deliverable !== undefined && appearsIn(output?.deliverable_excerpt ?? '', text);
  const audit = (eventType: string, reason?: string): void => {
    recordAudit(
      db,
      {
        actor: 'system',
        eventType,
        messageId: email.gmailMessageId,
        modelVersion: model.version,
        ...(reason ? { reason } : {}),
      },
      now,
    );
  };

  db.transaction(() => {
    db.prepare(
      `INSERT INTO classifications (message_id, level, confidence, rationale, evidence_span, due_date, due_basis,
         action_requested, security_related, model_version, prompt_version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      email.id,
      // The user's own rule for the sender comes last.
      applyEffect(output ? decideLevel(output, { ...email, suspicious }) : 'uncertain', senderEffect(db, email.sender)),
      output?.confidence ?? 'low',
      output ? clip(output.rationale, 280) : 'The model gave no valid answer. Please review this one yourself.',
      evidence,
      due,
      due ? (output?.due_basis ?? 'none') : 'none',
      output?.action_requested ? 1 : 0,
      output?.security_related ? 1 : 0,
      model.version,
      PROMPT_VERSION,
      now,
    );
    db.prepare('DELETE FROM preparation_items WHERE message_id = ? AND user_confirmed IS NULL').run(email.id);
    const rejected = db
      .prepare(
        `SELECT 1 FROM preparation_items p JOIN messages m ON m.id = p.message_id
         WHERE p.user_confirmed = 0 AND m.sender = ? AND p.deliverable_type = ?`,
      )
      .get(email.sender, deliverable ?? '');
    if (output && deliverable && cited && !rejected) {
      db.prepare(
        `INSERT INTO preparation_items (message_id, deliverable_type, summary, excerpt, next_step, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        email.id,
        deliverable,
        clip(output.deliverable_summary, 600),
        clip(output.deliverable_excerpt, 200),
        nextStep(deliverable, email.attachments.length > 0),
        now,
      );
    } else if (deliverable) {
      audit('preparation_dropped', cited ? 'rejected_before' : 'excerpt_not_found');
    }
    audit('classified', output ? undefined : 'invalid_output');
    if (suspicious) audit('suspicious_content');
  })();
}
