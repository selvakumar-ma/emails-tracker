import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { openDatabase } from '../../core/storage/database';
import { demoApi } from './api';
import { createAuth } from './auth';
import { seedDemo } from './demo';
import { createHandler } from './http';

const env = z
  .object({
    DEMO_PASSWORD: z.string().min(12, 'DEMO_PASSWORD needs at least 12 characters'),
    ALLOWED_ORIGIN: z
      .url()
      .refine((value) => new URL(value).origin === value, 'ALLOWED_ORIGIN must be an address with no path or slash'),
    PORT: z.coerce.number().int().positive().default(8787),
  })
  .parse(process.env);

// Sample data only, rebuilt on every start, so it lives in a temporary folder with a throwaway key.
const db = openDatabase(join(mkdtempSync(join(tmpdir(), 'assistant-demo-')), 'demo.db'), randomBytes(32).toString('hex'));
seedDemo(db);

const log = (code: string): void => {
  console.log(JSON.stringify({ time: new Date().toISOString(), code }));
};
const handler = createHandler({ auth: createAuth(env.DEMO_PASSWORD), calls: demoApi(db), origin: env.ALLOWED_ORIGIN, log });
const server = createServer(handler);
server.requestTimeout = 10_000;
server.listen(env.PORT, () => {
  log('listening');
});
