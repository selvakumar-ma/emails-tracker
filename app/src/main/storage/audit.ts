import { z } from 'zod';
import type { Db } from './database';

// Codes and ids only, so that no address, subject or body can be written here.
const code = z.string().max(64).regex(/^[a-z0-9_]+(:[a-z0-9_]+)?$/);
const identifier = z.string().max(64).regex(/^[A-Za-z0-9_.:-]+$/);

const auditEvent = z.strictObject({
  actor: z.enum(['system', 'user']),
  eventType: code,
  messageId: identifier.optional(),
  reason: code.optional(),
  modelVersion: identifier.optional(),
  ruleVersion: identifier.optional(),
});

export type AuditEvent = z.infer<typeof auditEvent>;

export function recordAudit(db: Db, event: AuditEvent, now = Date.now()): void {
  const e = auditEvent.parse(event);
  db.prepare(
    `INSERT INTO audit_events (time, actor, event_type, message_id, reason, model_version, rule_version)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(now, e.actor, e.eventType, e.messageId ?? null, e.reason ?? null, e.modelVersion ?? null, e.ruleVersion ?? null);
}
