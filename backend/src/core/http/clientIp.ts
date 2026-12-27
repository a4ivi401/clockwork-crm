import { isIPv6 } from 'node:net';
import type { Request } from 'express';

/**
 * Address used as a rate-limit key. IPv6 is cut to its /64: a single subscriber owns the whole prefix,
 * so per-address limits would be free to bypass.
 */
export function normalizeIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  const address = ip.split('%')[0]!;
  if (!isIPv6(address)) return ip;
  const [head = '', tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export const clientIp = (req: Request): string => normalizeIp(req.ip);
