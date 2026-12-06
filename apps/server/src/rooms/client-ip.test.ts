import { describe, expect, it } from 'vitest';
import { clientIp } from './client-ip.js';

const headers = { 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '198.51.100.8' };

describe('clientIp', () => {
  it.each(['127.0.0.1', '127.1.2.3', '::1', '::ffff:127.0.0.1'])(
    'trusts CF-Connecting-IP from the loopback peer %s',
    (peer) => {
      expect(clientIp(peer, headers)).toBe('198.51.100.7');
    },
  );

  it.each(['192.168.1.20', '203.0.113.5', '::ffff:10.0.0.2', '2001:db8::1', '128.0.0.1'])(
    'ignores spoofed headers from the non-loopback peer %s',
    (peer) => {
      expect(clientIp(peer, headers)).toBe(peer);
    },
  );

  it('falls back to the first X-Forwarded-For entry', () => {
    const forwarded = { 'x-forwarded-for': ' 2001:DB8::9 , 10.0.0.1' };

    expect(clientIp('127.0.0.1', forwarded)).toBe('2001:db8::9');
  });

  it.each([{}, { 'cf-connecting-ip': 'nonsense', 'x-forwarded-for': '' }])(
    'uses the socket address when the headers name no address: %o',
    (unusable) => {
      expect(clientIp('127.0.0.1', unusable)).toBe('127.0.0.1');
    },
  );

  it('copes with a socket that has no address', () => {
    expect(clientIp(undefined, headers)).toBe('unknown');
  });
});
