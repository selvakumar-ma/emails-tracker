import type { Item, ItemAction, ItemDetail, Level } from '../../shared/api';
import { recordAudit } from '../storage/audit';
import type { Db } from '../storage/database';
import { setRule, step } from './preferences';

const SELECT = `SELECT m.gmail_message_id AS id, m.sender, m.sender_name AS senderName, m.subject,
    m.received_at AS receivedAt, coalesce(m.user_level, c.level) AS level, m.user_level AS userLevel,
    c.confidence, c.rationale, c.evidence_span AS evidence, c.due_date AS dueDate, c.due_basis AS dueBasis,
    p.deliverable_type AS deliverable, p.summary AS prepSummary, p.excerpt AS prepExcerpt, p.next_step AS nextStep,
    m.handled_at AS handledAt, m.snoozed_until AS snoozedUntil
  FROM messages m
  JOIN classifications c ON c.id = (SELECT max(id) FROM classifications WHERE message_id = m.id)
  LEFT JOIN preparation_items p ON p.id = (SELECT max(id) FROM preparation_items
    WHERE message_id = m.id AND coalesce(user_confirmed, 1) = 1)`;

/** Newest first. The interface does its own filtering. */
export function listItems(db: Db, limit = 1000): Item[] {
  return db.prepare(`${SELECT} ORDER BY m.received_at DESC LIMIT ?`).all(limit) as Item[];
}

export function itemDetail(db: Db, id: string): ItemDetail | undefined {
  const item = db.prepare(`${SELECT} WHERE m.gmail_message_id = ?`).get(id) as Item | undefined;
  if (!item) return undefined;
  const row = db
    .prepare(
      'SELECT m.thread_id AS thread, a.email FROM messages m JOIN accounts a ON a.id = m.account_id WHERE m.gmail_message_id = ?',
    )
    .get(id) as { thread: string; email: string };
  const events = db
    .prepare(
      'SELECT time, event_type AS type, reason FROM audit_events WHERE message_id = ? ORDER BY time DESC LIMIT 20',
    )
    .all(id) as ItemDetail['events'];
  const url = `https://mail.google.com/mail/?authuser=${encodeURIComponent(row.email)}#all/${encodeURIComponent(row.thread)}`;
  return { item, url, events };
}

export function actOnItem(db: Db, id: string, action: ItemAction, now = Date.now()): void {
  const found = itemDetail(db, id);
  if (!found) return;
  const { item } = found;
  const update = (column: 'user_level' | 'handled_at' | 'snoozed_until', value: string | number | null): void => {
    db.prepare(`UPDATE messages SET ${column} = ? WHERE gmail_message_id = ?`).run(value, id);
  };
  const feedback = (type: string, previous: Level = item.level): void => {
    db.prepare('INSERT INTO feedback (gmail_message_id, type, previous_level, created_at) VALUES (?, ?, ?, ?)').run(
      id,
      type,
      previous,
      now,
    );
  };
  db.transaction(() => {
    switch (action.type) {
      case 'useful':
      case 'wrong':
        feedback(action.type);
        break;
      case 'more_important':
      case 'less_important':
        feedback(action.type);
        update('user_level', step(item.level, action.type === 'more_important'));
        break;
      case 'sender_important':
      case 'sender_low':
      case 'sender_critical': {
        feedback(action.type);
        const effect = {
          sender_important: 'at_least_high',
          sender_low: 'at_most_low',
          sender_critical: 'always_critical',
        } as const;
        setRule(db, item.sender, effect[action.type], now);
        const level = { sender_important: 'high', sender_low: 'low', sender_critical: 'critical' } as const;
        // The message being looked at changes too, but is never moved down by "important".
        if (!(action.type === 'sender_important' && item.level === 'critical')) update('user_level', level[action.type]);
        break;
      }
      case 'not_a_task':
        feedback(action.type);
        db.prepare(
          'UPDATE preparation_items SET user_confirmed = 0 WHERE message_id = (SELECT id FROM messages WHERE gmail_message_id = ?)',
        ).run(id);
        break;
      case 'handled':
        update('handled_at', now);
        break;
      case 'reopen':
        update('handled_at', null);
        update('snoozed_until', null);
        break;
      case 'snooze':
        update('snoozed_until', action.until);
        break;
    }
    recordAudit(db, { actor: 'user', eventType: `item_${action.type}`, messageId: id }, now);
  })();
}
