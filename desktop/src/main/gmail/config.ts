import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';

const config = z.object({
  GOOGLE_OAUTH_CLIENT_ID: z
    .string()
    .regex(/^[\w-]+\.apps\.googleusercontent\.com$/)
    .refine((id) => !id.startsWith('your-client-id')),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),
});

export interface OAuthConfig {
  clientId: string;
  clientSecret: string | undefined;
}

/** Reads the first file that exists. Returns undefined when there is none or it holds no usable client id. */
export function loadOAuthConfig(files: string[]): OAuthConfig | undefined {
  const file = files.find((candidate) => existsSync(candidate));
  if (!file) return undefined;
  const parsed = config.safeParse(parseEnv(readFileSync(file, 'utf8')));
  if (!parsed.success) return undefined;
  return { clientId: parsed.data.GOOGLE_OAUTH_CLIENT_ID, clientSecret: parsed.data.GOOGLE_OAUTH_CLIENT_SECRET };
}
