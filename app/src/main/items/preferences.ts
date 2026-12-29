import type { Level, Proposal, RuleEffect, SenderRule } from '../../shared/api';
import { recordAudit } from '../storage/audit';
import type { Db } from '../storage/database';

const ORDER: Level[] = ['low', 'normal', 'high', 'critical'];
const rank = (level: Level): number => ORDER.indexOf(level);
const PROPOSE_AFTER = 3;
const WINDOW_MS = 30 * 86_400_000;

/** One step up or down. An uncertain message moves to the side the user chose. */
export function step(level: Level, up: boolean): Level {
  if (level === 'uncertain') return up ? 'high' : 'low';
  return ORDER[Math.min(ORDER.length - 1, Math.max(0, rank(level) + (up ? 1 : -1)))] ?? level;
}

export function applyEffect(level: Level, effect: RuleEffect | undefined): Level {
  if (effect === 'always_critical') return 'critical';
  if (effect === 'at_least_high') return level === 'uncertain' || rank(level) < rank('high') ? 'high' : level;
  if (effect === 'at_most_low') return 'low';
  return level;
}

export function senderEffect(db: Db, sender: string): RuleEffect | undefined {
  const row = db
    .prepare("SELECT effect FROM rules WHERE scope = 'sender' AND active = 1 AND sender_or_pattern = ?")
    .get(sender) as { effect: RuleEffect } | undefined;
  return row?.effect;
}

/** One rule per sender. Only the user's own choices are ever stored here, never anything from an email. */
export function setRule(db: Db, sender: string, effect: RuleEffect, now = Date.now()): void {
  db.transaction(() => {
    db.prepare("DELETE FROM rules WHERE scope = 'sender' AND sender_or_pattern = ?").run(sender);
    db.prepare(
      "INSERT INTO rules (scope, sender_or_pattern, effect, source, created_at) VALUES ('sender', ?, ?, 'user', ?)",
    ).run(sender, effect, now);
    recordAudit(db, { actor: 'user', eventType: 'rule_set', reason: effect }, now);
  })();
}

export function removeRule(db: Db, id: number): void {
  if (db.prepare('DELETE FROM rules WHERE id = ?').run(id).changes) {
    recordAudit(db, { actor: 'user', eventType: 'rule_removed' });
  }
}

export function listRules(db: Db): SenderRule[] {
  return db
    .prepare(
      `SELECT r.id, r.sender_or_pattern AS sender, r.effect, r.created_at AS createdAt,
         (SELECT count(*) FROM messages m JOIN classifications c ON c.message_id = m.id
           WHERE m.sender = r.sender_or_pattern AND c.created_at >= r.created_at) AS affected
       FROM rules r WHERE r.active = 1 ORDER BY r.created_at DESC`,
    )
    .all() as SenderRule[];
}

/** Three corrections in the same direction suggest a rule. It applies only if the user accepts it. */
export function proposals(db: Db, now = Date.now()): Proposal[] {
  const rows = db
    .prepare(
      `SELECT m.sender, f.type, count(*) AS n FROM feedback f
       JOIN messages m ON m.gmail_message_id = f.gmail_message_id
       WHERE f.type IN ('more_important', 'less_important') AND f.created_at >= ?
         AND NOT EXISTS (SELECT 1 FROM rules r WHERE r.sender_or_pattern = m.sender AND r.active = 1)
       GROUP BY m.sender, f.type`,
    )
    .all(now - WINDOW_MS) as { sender: string; type: string; n: number }[];
  return rows
    .filter((row) => row.n >= PROPOSE_AFTER && !rows.some((o) => o.sender === row.sender && o.type !== row.type))
    .map((row) => ({
      sender: row.sender,
      effect: row.type === 'more_important' ? 'at_least_high' : 'at_most_low',
      count: row.n,
    }));
}

/** Removes rules and corrections. Accuracy labels are kept. */
export function resetPreferences(db: Db): void {
  db.transaction(() => {
    db.prepare('DELETE FROM rules').run();
    db.prepare("DELETE FROM feedback WHERE type <> 'eval_label'").run();
    recordAudit(db, { actor: 'user', eventType: 'preferences_reset' });
  })();
}
