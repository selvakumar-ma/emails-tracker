import type { ClassifyProblem, ClassifyStatus, LabelCandidate } from '../../../../shared/api';
import type { Db } from '../../../../core/storage/database';
import type { Logger } from '../storage/logger';
import { readSettings, writeSettings } from '../../../../core/storage/settings';
import { GmailApiError, type GmailClient } from '../sync/gmailApi';
import { classifyBulk, classifyMessage } from './classify';
import { readContent } from './content';
import { LABEL_TYPE } from './evaluation';
import { DEFAULT_MODEL, OllamaError, type LocalModel, type ModelProvider } from './ollama';
import { PROMPT_VERSION } from './prompt';
import { bulkCategory } from './rules';

export interface ClassifyDeps {
  db: Db;
  log: Logger;
  provider: ModelProvider;
  client: () => Promise<GmailClient | undefined>;
  isExposed: () => Promise<boolean>;
}

interface Pending {
  id: number;
  gmailMessageId: string;
  sender: string;
  senderName: string | null;
  subject: string;
  receivedAt: number;
  labels: string;
  accountId: number;
  email: string;
}

const MINUTE = 60_000;
/** How long a message waits after its first, second and later failures. */
const RETRY_AFTER = [5 * MINUTE, 30 * MINUTE, 120 * MINUTE];

export function createClassifyService(deps: ClassifyDeps) {
  const { db, log, provider } = deps;
  let running: Promise<void> | undefined;
  let stopped = false;
  let problem: ClassifyProblem | undefined;
  let models: LocalModel[] = [];
  let exposed = false;
  /** Messages that failed, set aside so that older mail is still ranked. Forgotten on restart. */
  const failed = new Map<number, { times: number; until: number }>();

  const chosen = (): LocalModel | undefined => {
    const wanted = readSettings(db).model;
    return models.find((m) => m.name === wanted) ?? models.find((m) => m.name === DEFAULT_MODEL) ?? models[0];
  };

  /** Mail never classified, plus labelled mail that the chosen model has not yet ranked. */
  const queue = `FROM messages m JOIN accounts a ON a.id = m.account_id AND a.status = 'connected'
    WHERE NOT EXISTS (SELECT 1 FROM classifications c WHERE c.message_id = m.id)
       OR (EXISTS (SELECT 1 FROM feedback f WHERE f.type = '${LABEL_TYPE}' AND f.gmail_message_id = m.gmail_message_id)
           AND NOT EXISTS (SELECT 1 FROM classifications c
             WHERE c.message_id = m.id AND c.model_version = @model AND c.prompt_version = '${PROMPT_VERSION}'))`;

  async function refreshModels(): Promise<boolean> {
    try {
      models = await provider.list();
    } catch {
      models = [];
      problem = 'ollama_unreachable';
      return false;
    }
    exposed = await deps.isExposed();
    problem = models.length === 0 ? 'no_model' : undefined;
    return models.length > 0;
  }

  async function drain(): Promise<void> {
    if (!(await refreshModels())) return;
    const skipped = new Set([...failed].filter(([, f]) => f.until > Date.now()).map(([id]) => id));
    let failures = 0;
    let done = 0;
    while (!stopped) {
      const model = chosen();
      if (!model) break;
      const next = (
        db
          .prepare(
            `SELECT m.id, m.gmail_message_id AS gmailMessageId, m.sender, m.sender_name AS senderName, m.subject,
               m.received_at AS receivedAt, m.label_ids_json AS labels, a.id AS accountId, a.email
             ${queue} ORDER BY m.received_at DESC LIMIT @limit`,
          )
          .all({ model: model.version, limit: skipped.size + 1 }) as Pending[]
      ).find((row) => !skipped.has(row.id));
      if (!next) break;
      const labelIds = JSON.parse(next.labels) as string[];
      const category = bulkCategory(labelIds, next.subject);
      if (category) {
        classifyBulk(db, model, next, category);
        done++;
        continue;
      }
      const stillWanted = (): boolean =>
        !stopped &&
        db
          .prepare(
            `SELECT 1 FROM messages m JOIN accounts a ON a.id = m.account_id
             WHERE m.id = ? AND m.gmail_message_id = ? AND a.status = 'connected'`,
          )
          .get(next.id, next.gmailMessageId) !== undefined;
      try {
        const client = await deps.client();
        if (!client) break;
        const content = readContent(await client.fullMessage(next.gmailMessageId), next.email.toLowerCase());
        const knownSender = await client.hasSentTo(next.sender);
        await classifyMessage(
          db,
          provider,
          model,
          { ...next, ...content, knownSender, labelIds },
          readSettings(db).timeZone,
          stillWanted,
        );
        failed.delete(next.id);
        done++;
      } catch (error) {
        if (error instanceof GmailApiError && error.code === 'not_found') {
          db.prepare('DELETE FROM messages WHERE id = ?').run(next.id);
          continue;
        }
        if (error instanceof GmailApiError) {
          log('warn', 'classify_failed', { code: error.code, messageId: next.gmailMessageId });
          problem = 'mail_unavailable';
          break;
        }
        // One bad message must not block the rest.
        const reason =
          error instanceof OllamaError ? `http_${String(error.status)}` : error instanceof Error ? error.name : 'unknown';
        log('warn', 'classify_failed', { code: `model:${reason}`, messageId: next.gmailMessageId });
        const times = (failed.get(next.id)?.times ?? 0) + 1;
        const wait = RETRY_AFTER[Math.min(times, RETRY_AFTER.length) - 1] ?? MINUTE;
        failed.set(next.id, { times, until: Date.now() + wait });
        skipped.add(next.id);
        if (++failures >= 3) {
          problem = 'model_failed';
          break;
        }
      }
    }
    // Keep the warning up while several messages are set aside and nothing else gets through.
    if (done === 0 && [...failed.values()].filter((f) => f.until > Date.now()).length >= 3) problem ??= 'model_failed';
    if (done > 0) log('info', 'classified', { count: done });
  }

  function run(): Promise<void> {
    if (running) return running;
    running = drain()
      .catch(() => {
        log('error', 'classify_crashed');
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }

  return {
    run,
    stop(): void {
      stopped = true;
    },
    setModel(name: string): void {
      if (!models.some((m) => m.name === name)) return;
      writeSettings(db, { model: name });
      failed.clear(); // another model may manage what this one could not
    },
    status(): ClassifyStatus {
      const model = chosen();
      const waiting = db.prepare(`SELECT count(*) AS n ${queue}`).get({ model: model?.version ?? '' }) as { n: number };
      return {
        running: running !== undefined,
        waiting: waiting.n,
        models: models.map((m) => m.name),
        ...(model ? { model: model.name } : {}),
        ...(problem ? { problem } : {}),
        exposed,
      };
    },
    /** A message still without a label, in no particular order, and without the model's answer. */
    labelCandidate(): LabelCandidate {
      const labelled = db.prepare('SELECT count(*) AS n FROM feedback WHERE type = ?').get(LABEL_TYPE) as { n: number };
      const message = db
        .prepare(
          `SELECT gmail_message_id AS id, sender, subject, received_at AS receivedAt FROM messages m
           WHERE NOT EXISTS (SELECT 1 FROM feedback f WHERE f.type = ? AND f.gmail_message_id = m.gmail_message_id)
           ORDER BY random() LIMIT 1`,
        )
        .get(LABEL_TYPE) as LabelCandidate['message'] | undefined;
      return { labelled: labelled.n, ...(message ? { message } : {}) };
    },
  };
}
