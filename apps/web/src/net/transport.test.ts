import { afterEach, describe, expect, it, vi } from 'vitest';
import { webSocketUrl } from './config';
import { createCredentialStore, CREDENTIALS_KEY } from './credentials';
import { webSocketTransport } from './transport';

afterEach(() => vi.unstubAllGlobals());

describe('webSocketTransport', () => {
  it('forwards socket callbacks and is silent after close', () => {
    const socket = {
      onopen: null as (() => void) | null,
      onmessage: null as ((m: { data: unknown }) => void) | null,
      onclose: null as (() => void) | null,
      send: vi.fn(),
      close: vi.fn(),
    };
    vi.stubGlobal(
      'WebSocket',
      vi.fn(function () {
        return socket;
      }),
    );
    const listener = { open: vi.fn(), message: vi.fn(), close: vi.fn() };

    const transport = webSocketTransport('ws://example.test/ws')(listener);
    socket.onopen?.();
    socket.onmessage?.({ data: 'hello' });
    socket.onclose?.();
    transport.send('out');
    transport.close();

    expect(listener.open).toHaveBeenCalled();
    expect(listener.message).toHaveBeenCalledWith('hello');
    expect(listener.close).toHaveBeenCalled();
    expect(socket.send).toHaveBeenCalledWith('out');
    expect(socket.close).toHaveBeenCalled();
    expect(socket.onclose).toBeNull();
  });
});

describe('webSocketUrl', () => {
  it('follows the page protocol unless overridden', () => {
    expect(webSocketUrl({ protocol: 'https:', host: 'a.test' })).toBe('wss://a.test/ws');
    expect(webSocketUrl({ protocol: 'http:', host: 'a.test:5173' })).toBe('ws://a.test:5173/ws');
    expect(webSocketUrl({ protocol: 'http:', host: 'a.test' }, 'ws://b.test/x')).toBe(
      'ws://b.test/x',
    );
  });
});

describe('createCredentialStore', () => {
  it.each(['not json', 'null', '{"roomCode":"nope","playerToken":"x"}'])(
    'ignores the stored value %s',
    (raw) => {
      window.localStorage.setItem(CREDENTIALS_KEY, raw);

      expect(createCredentialStore().load()).toBeNull();
    },
  );

  it('prefers a newer value that storage refused over the older stored one', () => {
    const older = { roomCode: 'ABCD', playerToken: 'older-token-of-16ch' };
    const newer = { roomCode: 'K7P4', playerToken: 'newer-token-of-16ch' };
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(older));
    const store = createCredentialStore(() => ({
      getItem: (key) => window.localStorage.getItem(key),
      removeItem: (key) => window.localStorage.removeItem(key),
      setItem() {
        throw new DOMException('full', 'QuotaExceededError');
      },
    }));

    store.save(newer);
    expect(store.load()).toEqual(newer);
    store.clear('K7P4');
    // The other room's entry was not ours to remove.
    expect(store.load()).toEqual(older);
  });

  it('only clears the credentials of the named room', () => {
    const store = createCredentialStore();
    store.save({ roomCode: 'K7P4', playerToken: 'a-token-of-16-chars' });

    store.clear('ABCD');
    expect(store.load()).not.toBeNull();
    store.clear('K7P4');
    expect(store.load()).toBeNull();
  });
});
