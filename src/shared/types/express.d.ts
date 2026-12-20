import type { Logger } from 'pino';

/**
 * Augment Express' Request with the per-request fields our middleware attaches.
 * `id` comes from requestId middleware; `log` is a child logger from pino-http.
 */
/** The authenticated principal attached by the `authenticate` middleware. */
export interface AuthUser {
  id: string;
  role: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      id: string;
      log: Logger;
      user?: AuthUser;
    }
  }
}

export {};
