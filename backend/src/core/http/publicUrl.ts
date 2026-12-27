import type { Request } from 'express';
import { MisconfiguredHostError } from '../errors/AppError.js';

/** Origin the outside world uses, without a trailing slash. */
export type PublicUrl = (req: Request) => string;

/**
 * `PUBLIC_URL` wins. Otherwise the origin comes from the request, but only for `trustedHosts`: the Host header is
 * chosen by the client and must not end up in OAuth metadata. `trustedHosts` undefined accepts any host.
 */
export const publicUrlResolver =
  (configured: string | undefined, trustedHosts?: readonly string[]): PublicUrl =>
  (req) => {
    if (configured) return configured.replace(/\/+$/, '');
    const host = req.get('host') ?? '';
    if (trustedHosts && !trustedHosts.includes(host.replace(/:\d+$/, '').toLowerCase())) {
      throw new MisconfiguredHostError('server.unknownHost');
    }
    return `${req.protocol}://${host}`;
  };
