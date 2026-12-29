import { z } from 'zod';

export const LEVELS = ['critical', 'high', 'normal', 'low', 'uncertain'] as const;
export const NEXT_STEPS = [
  'review the attached brief',
  'prepare a presentation outline',
  'draft the report outline',
  'reply to confirm the deadline',
] as const;

/**
 * What the model may say. It has no field that triggers an action.
 * The order matters: the model writes evidence and reasons before it chooses a level.
 */
export const modelOutput = z.object({
  evidence_span: z.string(),
  rationale: z.string().min(1),
  action_requested: z.boolean(),
  security_related: z.boolean(),
  // "none" is a value of its own: small models choose an empty object far too readily.
  deliverable: z.enum(['none', 'document', 'spreadsheet', 'presentation', 'other']),
  deliverable_excerpt: z.string(),
  deliverable_summary: z.string(),
  due_basis: z.enum(['explicit', 'inferred', 'none']),
  due_date: z.string().nullable(),
  level: z.enum(LEVELS),
  confidence: z.enum(['low', 'medium', 'high']),
});

export type ModelOutput = z.infer<typeof modelOutput>;
