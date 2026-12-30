import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { z } from 'zod';
import { modelOutput } from './schema';

/** Fixed to this machine. Email text is never sent anywhere else. */
const HOST = '127.0.0.1';
const PORT = 11434;
const BASE = `http://${HOST}:${String(PORT)}`;

export interface LocalModel {
  name: string;
  /** Name plus a short digest, stored with every result. */
  version: string;
}

export const DEFAULT_MODEL = 'granite4.2:3b';

/** Ollama answered with an error. Only the status is kept, so that no email text can reach the log. */
export class OllamaError extends Error {
  constructor(readonly status: number) {
    super(`Ollama ${String(status)}`);
  }
}

export interface ModelProvider {
  list: () => Promise<LocalModel[]>;
  /** Returns the model's raw text. The caller validates it. */
  generate: (model: string, system: string, user: string) => Promise<string>;
}

const tags = z.object({ models: z.array(z.object({ name: z.string(), digest: z.string() })) });
const chat = z.object({ message: z.object({ content: z.string() }) });

/** Cloud models run on Ollama's servers, so they are never offered. */
export const isLocalModel = (name: string): boolean => !/cloud/i.test(name) && !/embed/i.test(name);

export function createOllama(request: typeof fetch = fetch): ModelProvider {
  async function call(path: string, timeoutMs: number, body?: unknown): Promise<unknown> {
    const response = await request(`${BASE}${path}`, {
      ...(body === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new OllamaError(response.status);
    return response.json();
  }

  return {
    async list() {
      const { models } = tags.parse(await call('/api/tags', 10_000));
      return models
        .filter((m) => isLocalModel(m.name))
        .map((m) => ({ name: m.name, version: `${m.name.slice(0, 51)}:${m.digest.slice(0, 12)}`.replace(/[^\w.:-]/g, '-') }));
    },
    async generate(model, system, user) {
      if (!isLocalModel(model)) throw new Error('Model is not local');
      const chatRequest = {
        model,
        stream: false,
        think: false,
        keep_alive: '10m',
        format: z.toJSONSchema(modelOutput),
        options: { temperature: 0, num_ctx: 4096, num_predict: 700 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      };
      try {
        return chat.parse(await call('/api/chat', 600_000, chatRequest)).message.content;
      } catch (error) {
        // A crashed model stays loaded and fails every later request, so it is unloaded.
        if (error instanceof OllamaError && error.status >= 500) {
          await call('/api/generate', 30_000, { model, keep_alive: 0 }).catch(() => undefined);
        }
        throw error;
      }
    },
  };
}

/** True when Ollama also answers on a network address of this PC. It has no password. */
export async function isExposedToNetwork(port = PORT): Promise<boolean> {
  const addresses = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => !a.internal && a.family === 'IPv4')
    .map((a) => a.address);
  const results = await Promise.all(
    addresses.map(
      (address) =>
        new Promise<boolean>((resolve) => {
          const socket = connect({ host: address, port });
          const done = (open: boolean): void => {
            socket.destroy();
            resolve(open);
          };
          socket.setTimeout(1000, () => {
            done(false);
          });
          socket.once('connect', () => {
            done(true);
          });
          socket.once('error', () => {
            done(false);
          });
        }),
    ),
  );
  return results.includes(true);
}
