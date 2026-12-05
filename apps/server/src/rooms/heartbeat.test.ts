import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startHeartbeat } from './heartbeat.js';

function fakeSocket() {
  const listeners = new Map<string, () => void>();
  return {
    ping: vi.fn(),
    terminate: vi.fn(),
    on: (event: string, listener: () => void) => listeners.set(event, listener),
    emit: (event: 'pong' | 'close') => listeners.get(event)?.(),
  };
}

describe('startHeartbeat', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps a socket that answers and terminates one that stops', () => {
    const socket = fakeSocket();
    startHeartbeat(socket, 100);

    vi.advanceTimersByTime(100);
    socket.emit('pong');
    vi.advanceTimersByTime(100);
    expect(socket.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);

    expect(socket.terminate).toHaveBeenCalledOnce();
  });

  it('stops when the socket closes', () => {
    const socket = fakeSocket();
    startHeartbeat(socket, 100);

    socket.emit('close');

    expect(vi.getTimerCount()).toBe(0);
  });
});
