// Invented mail for the demo. Every person, company and address here is made up.
import type { Level } from '../../shared/api';
import { setRule } from '../../core/items/preferences';
import type { Db } from '../../core/storage/database';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface Sample {
  from: [name: string, address: string];
  subject: string;
  hoursAgo: number;
  level: Level;
  confidence?: 'low' | 'medium' | 'high';
  why: string;
  evidence: string;
  dueInDays?: number;
  prepare?: { type: 'document' | 'spreadsheet' | 'presentation'; summary: string; next: string };
}

const priya: Sample['from'] = ['Priya Raman', 'priya.raman@northwind.example'];
const marcus: Sample['from'] = ['Marcus Lee', 'marcus.lee@northwind.example'];
const elena: Sample['from'] = ['Elena Petrova', 'elena@contoso-partners.example'];

export const samples: readonly Sample[] = [
  {
    from: ['Account Security', 'security@cloudvault.example'],
    subject: 'New sign-in to your account from an unknown device',
    hoursAgo: 1,
    level: 'critical',
    why: 'A security notice asks you to confirm a sign-in you may not have made.',
    evidence: 'If this was not you, secure your account immediately.',
  },
  {
    from: priya,
    subject: 'Board review moved up: need the Q4 deck by tomorrow',
    hoursAgo: 3,
    level: 'critical',
    why: 'A direct request with a deadline of tomorrow.',
    evidence: 'Can you send me the Q4 results deck by tomorrow morning?',
    dueInDays: 1,
    prepare: {
      type: 'presentation',
      summary: 'Priya needs the Q4 results presentation before the board review. The review was moved earlier.',
      next: 'prepare a presentation outline',
    },
  },
  {
    from: elena,
    subject: 'Signature needed before the contract lapses',
    hoursAgo: 6,
    level: 'high',
    why: 'The sender asks for a decision before the current contract ends.',
    evidence: 'Please confirm within three days so the services continue without a gap.',
    dueInDays: 3,
  },
  {
    from: marcus,
    subject: 'Budget figures for next year',
    hoursAgo: 9,
    level: 'high',
    why: 'You are asked to prepare a budget spreadsheet within days.',
    evidence: 'Could you put together the team budget spreadsheet in the next four days?',
    dueInDays: 4,
    prepare: {
      type: 'spreadsheet',
      summary: 'Marcus asks for next year’s team budget. It is wanted within four days.',
      next: 'reply to confirm the deadline',
    },
  },
  {
    from: priya,
    subject: 'Draft proposal for the Fabrikam rollout',
    hoursAgo: 22,
    level: 'high',
    why: 'You are asked to draft a proposal.',
    evidence: 'Please draft a two-page proposal on scope and timeline within six days.',
    dueInDays: 6,
    prepare: {
      type: 'document',
      summary: 'A two-page rollout proposal is wanted. It should cover scope and timeline.',
      next: 'draft the report outline',
    },
  },
  {
    from: ['Jordan Blake', 'jordan.blake@fabrikam.example'],
    subject: 'Can we move our call?',
    hoursAgo: 26,
    level: 'normal',
    why: 'A scheduling question with no urgent deadline.',
    evidence: 'Would Thursday afternoon work instead?',
  },
  {
    from: marcus,
    subject: 'Notes from Monday’s planning session',
    hoursAgo: 30,
    level: 'normal',
    why: 'Shared notes for reference, with no request.',
    evidence: 'Sharing the notes so everyone has them.',
  },
  {
    from: ['People Team', 'people@northwind.example'],
    subject: 'Holiday calendar for the new year',
    hoursAgo: 47,
    level: 'normal',
    why: 'Company information that is relevant but needs no action.',
    evidence: 'The calendar for next year is now published.',
  },
  {
    from: ['Sam Ortiz', 'sam.ortiz@contoso-partners.example'],
    subject: 'Re: that thing we discussed',
    hoursAgo: 50,
    level: 'uncertain',
    confidence: 'low',
    why: 'The message does not say what is wanted or by when.',
    evidence: 'Any movement on this?',
  },
  {
    from: ['Cloudvault Billing', 'billing@cloudvault.example'],
    subject: 'Your receipt for December',
    hoursAgo: 55,
    level: 'low',
    why: 'An automated receipt with no action needed.',
    evidence: 'Thank you for your payment.',
  },
  {
    from: ['Tech Weekly', 'news@techweekly.example'],
    subject: 'Ten tools worth a look this week',
    hoursAgo: 70,
    level: 'low',
    why: 'A newsletter.',
    evidence: 'Here are this week’s picks.',
  },
  {
    from: ['Metro Events', 'offers@metroevents.example'],
    subject: 'Early-bird tickets end soon',
    hoursAgo: 96,
    level: 'low',
    why: 'A promotion.',
    evidence: 'Save 20% when you book this month.',
  },
];

const date = (time: number): string => new Date(time).toISOString().slice(0, 10);

/** Replaces everything with the sample mailbox. Dates are relative to now, so the demo never looks old. */
export function seedDemo(db: Db, now = Date.now()): void {
  db.transaction(() => {
    for (const table of ['accounts', 'feedback', 'rules', 'settings', 'audit_events']) {
      db.prepare(`DELETE FROM ${table}`).run();
    }
    const account = db
      .prepare("INSERT INTO accounts (email, scopes, status, created_at) VALUES (?, 'demo', 'connected', ?)")
      .run('demo.user@northwind.example', now - 30 * DAY).lastInsertRowid;
    samples.forEach((sample, index) => {
      const received = now - sample.hoursAgo * HOUR;
      const id = `demo-${String(index + 1)}`;
      const message = db
        .prepare(
          `INSERT INTO messages (account_id, gmail_message_id, thread_id, sender, sender_name, subject, snippet,
             received_at, label_ids_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '["INBOX"]')`,
        )
        .run(account, id, id, sample.from[1], sample.from[0], sample.subject, sample.evidence, received).lastInsertRowid;
      const due = sample.dueInDays === undefined ? null : date(now + sample.dueInDays * DAY);
      db.prepare(
        `INSERT INTO classifications (message_id, level, confidence, rationale, evidence_span, due_date, due_basis,
           action_requested, security_related, model_version, prompt_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'sample', 'demo', ?)`,
      ).run(
        message,
        sample.level,
        sample.confidence ?? 'high',
        sample.why,
        sample.evidence,
        due,
        // The samples give days, not dates, so every date is worked out.
        due === null ? 'none' : 'inferred',
        sample.level === 'critical' || sample.level === 'high' ? 1 : 0,
        received,
      );
      if (sample.prepare) {
        db.prepare(
          `INSERT INTO preparation_items (message_id, deliverable_type, summary, excerpt, next_step, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(message, sample.prepare.type, sample.prepare.summary, sample.evidence, sample.prepare.next, received);
      }
    });
    setRule(db, 'news@techweekly.example', 'at_most_low', now - 5 * DAY);
  })();
}
