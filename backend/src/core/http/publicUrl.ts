import type { Request } from 'express';

/** Origin the outside world uses, without a trailing slash. */
export type PublicUrl = (req: Request) => string;

/** `PUBLIC_URL` wins; otherwise trust what the reverse proxy forwarded. */
export const publicUrlResolver =
  (configured: string | undefined): PublicUrl =>
  (req) =>
    configured?.replace(/\/+$/, '') ?? `${req.protocol}://${req.get('host')}`;
