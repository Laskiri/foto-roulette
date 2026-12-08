import { isIP } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';

/**
 * The address to rate-limit a client by.
 *
 * In production a cloudflared tunnel on the same machine forwards every request, so for a loopback
 * peer `CF-Connecting-IP` names the real client. Any other peer could have written that header
 * itself, so only its socket address counts. `X-Forwarded-For` is deliberately not trusted.
 */
export function clientIp(remoteAddress: string | undefined, headers: IncomingHttpHeaders): string {
  const peer = remoteAddress ?? 'unknown';
  if (!isLoopback(peer)) return peer;
  return firstAddress(headers['cf-connecting-ip']) ?? peer;
}

function isLoopback(address: string): boolean {
  const unmapped = address.replace(/^::ffff:/i, '');
  return unmapped === '::1' || (isIP(unmapped) === 4 && unmapped.startsWith('127.'));
}

/** The first entry of a comma-separated header, or `undefined` if that is not an IP address. */
function firstAddress(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  const first = value?.split(',')[0]?.trim().toLowerCase();
  return first && isIP(first) ? first : undefined;
}
