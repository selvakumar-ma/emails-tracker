import type { EvaluationResult, LabelLevel } from '../../../../shared/api';
import type { Db } from '../../../../core/storage/database';

export const LABEL_TYPE = 'eval_label';
const LABELS: LabelLevel[] = ['critical', 'high', 'normal', 'low'];

export function saveLabel(db: Db, gmailMessageId: string, level: LabelLevel, now = Date.now()): void {
  db.transaction(() => {
    db.prepare('DELETE FROM feedback WHERE type = ? AND gmail_message_id = ?').run(LABEL_TYPE, gmailMessageId);
    db.prepare('INSERT INTO feedback (gmail_message_id, type, note, created_at) VALUES (?, ?, ?, ?)').run(
      gmailMessageId,
      LABEL_TYPE,
      level,
      now,
    );
  })();
}

const ratio = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/** Compares the latest result of each model and prompt with the labels the user gave. */
export function evaluate(db: Db): EvaluationResult[] {
  const rows = db
    .prepare(
      `SELECT c.model_version AS model, c.prompt_version AS prompt, c.level AS predicted, f.note AS actual
       FROM feedback f
       JOIN messages m ON m.gmail_message_id = f.gmail_message_id
       JOIN classifications c ON c.message_id = m.id
       WHERE f.type = ? AND c.id IN (SELECT max(id) FROM classifications GROUP BY message_id, model_version, prompt_version)`,
    )
    .all(LABEL_TYPE) as { model: string; prompt: string; predicted: string; actual: string }[];
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = `${row.model} ${row.prompt}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map((group) => ({
    model: group[0]?.model ?? '',
    prompt: group[0]?.prompt ?? '',
    count: group.length,
    correct: group.filter((r) => r.predicted === r.actual).length,
    criticalFalseAlarms: group.filter((r) => r.predicted === 'critical' && r.actual !== 'critical').length,
    levels: LABELS.map((level) => {
      const hit = group.filter((r) => r.predicted === level && r.actual === level).length;
      return {
        level,
        precision: ratio(hit, group.filter((r) => r.predicted === level).length),
        recall: ratio(hit, group.filter((r) => r.actual === level).length),
      };
    }),
  }));
}
