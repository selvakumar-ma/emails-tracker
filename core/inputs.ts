// What the interface may send. Shared by the desktop app and the web backend.
import { z } from 'zod';

export const id = z.string().regex(/^[\w-]{1,64}$/);
export const sender = z.string().min(1).max(320);
export const effect = z.enum(['at_least_high', 'at_most_low', 'always_critical']);
export const action = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum([
      'useful',
      'wrong',
      'more_important',
      'less_important',
      'sender_important',
      'sender_low',
      'sender_critical',
      'not_a_task',
      'handled',
      'reopen',
    ]),
  }),
  z.strictObject({ type: z.literal('snooze'), until: z.number().int().positive() }),
]);
