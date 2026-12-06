import type { RoomPhase, ServerEvent } from '@foto-roulette/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_PLAYER_TOKEN, MOCK_ROOM_CODE, mockSnapshot } from '../mocks/fixtures';
import { createMockNetwork } from '../mocks/mockSocket';
import { CONNECT_TIMEOUT_MS, STABLE_CONNECTION_MS, backoffDelay } from './client';
import { createCredentialStore, CREDENTIALS_KEY } from './credentials';
import { bindPageLifecycle } from './lifecycle';
import { createRoomSession, STALE_AFTER_HIDDEN_MS } from './session';

const credentials = { roomCode: MOCK_ROOM_CODE, playerToken: MOCK_PLAYER_TOKEN };
const reconnect = { type: 'reconnect', ...credentials };

const joinedEvent = (phase: RoomPhase): ServerEvent => ({
  type: 'room_joined',
  role: 'player',
  playerId: 'p1',
  playerToken: MOCK_PLAYER_TOKEN,
  snapshot: mockSnapshot(phase),
});
const errorEvent = (code: Extract<ServerEvent, { type: 'error' }>['code']): ServerEvent => ({
  type: 'error',
  code,
  message: code,
});

function setup() {
  const network = createMockNetwork();
  const store = createCredentialStore();
  const session = createRoomSession({ transport: network.transport, credentials: store });
  return { network, session, credentialStore: store, state: () => session.store.getState() };
}

/** A session that has created a room and is online in `phase`. */
function online(phase: RoomPhase = 'LOBBY') {
  const context = setup();
  context.session.createRoom({ name: 'Sofie', emoji: '🦊' });
  context.network.latest().open();
  context.network.latest().receive(joinedEvent(phase));
  return context;
}

const stored = () => window.localStorage.getItem(CREDENTIALS_KEY);

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('joining', () => {
  it('sends create_room once open and persists the membership', () => {
    const { network, state } = online();

    expect(network.sockets).toHaveLength(1);
    expect(network.latest().sent).toEqual([{ type: 'create_room', name: 'Sofie', emoji: '🦊' }]);
    expect(state().connection).toBe('online');
    expect(JSON.parse(stored()!)).toEqual(credentials);
  });

  it('gives up a rejected join and keeps the error', () => {
    const { network, session, state } = setup();
    session.joinRoom({ roomCode: MOCK_ROOM_CODE, name: 'Mads', emoji: '🐼' });
    network.latest().open();

    network.latest().receive(errorEvent('name_taken'));
    vi.runAllTimers();

    expect(state()).toMatchObject({ connection: 'idle', lastError: { code: 'name_taken' } });
    expect(network.sockets).toHaveLength(1);
    expect(stored()).toBeNull();
  });

  it('keeps an unsent join until a connection opens', () => {
    const { network, session, state } = setup();
    session.createRoom({ name: 'Sofie', emoji: '🦊' });

    network.latest().drop();
    expect(state().connection).toBe('connecting');
    vi.advanceTimersByTime(backoffDelay(0));
    network.latest().open();

    expect(network.latest().sent.map((e) => e.type)).toEqual(['create_room']);
  });

  it('never repeats a join that may have reached the server', () => {
    const { network, session, state } = setup();
    session.createRoom({ name: 'Sofie', emoji: '🦊' });
    network.latest().open();

    network.latest().drop();
    vi.runAllTimers();

    expect(network.sockets).toHaveLength(1);
    expect(state()).toMatchObject({ connection: 'idle', lastError: { code: 'connection_lost' } });
  });

  it('rejoins a TV by joining again, without persisting anything', () => {
    const { network, session } = setup();
    session.joinTv(MOCK_ROOM_CODE);
    network.latest().open();
    network.latest().receive({
      type: 'room_joined',
      role: 'tv',
      hostControls: false,
      snapshot: mockSnapshot('LOBBY', { viewer: 'tv' }),
    });

    network.latest().drop();
    vi.advanceTimersByTime(backoffDelay(0));
    network.latest().open();

    expect(network.latest().sent).toEqual([
      { type: 'join_room', role: 'tv', roomCode: MOCK_ROOM_CODE },
    ]);
    expect(stored()).toBeNull();
  });
});

describe('reconnect', () => {
  it('drops, backs off, rejoins with the token and restores the state', () => {
    const { network, state } = online('LOBBY');

    network.latest().drop();
    expect(state().connection).toBe('reconnecting');
    expect(state().snapshot?.phase).toBe('LOBBY');

    // Failed attempts wait longer each time, up to the maximum.
    for (const [index, delay] of [500, 1000, 2000, 4000, 8000, 10_000, 10_000].entries()) {
      vi.advanceTimersByTime(delay - 1);
      expect(network.sockets).toHaveLength(index + 1);
      vi.advanceTimersByTime(1);
      expect(network.sockets).toHaveLength(index + 2);
      if (index < 6) network.latest().drop();
    }

    network.latest().open();
    expect(network.latest().sent).toEqual([reconnect]);
    // Open is not enough: the room is restored only by the reply.
    expect(state().connection).toBe('reconnecting');

    network.latest().receive(joinedEvent('ROUND_ACTIVE'));
    expect(state().connection).toBe('online');
    expect(state().snapshot?.phase).toBe('ROUND_ACTIVE');

    // A successful rejoin starts the backoff over.
    network.latest().drop();
    const count = network.sockets.length;
    vi.advanceTimersByTime(500);
    expect(network.sockets).toHaveLength(count + 1);
  });

  it('rejoins from storage after a reload', () => {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
    const { network, session, state } = setup();

    expect(session.resume('ABCD')).toBe(false);
    expect(session.resume(MOCK_ROOM_CODE)).toBe(true);
    expect(session.resume(MOCK_ROOM_CODE)).toBe(true);
    expect(state().connection).toBe('reconnecting');
    network.latest().open();

    expect(network.sockets).toHaveLength(1);
    expect(network.latest().sent).toEqual([reconnect]);
  });

  it('abandons a connection attempt that hangs', () => {
    const { network, state } = online();
    network.latest().drop();
    vi.advanceTimersByTime(500);

    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);

    expect(network.latest().closed).toBe(true);
    expect(state().connection).toBe('reconnecting');
    vi.advanceTimersByTime(1000);
    expect(network.sockets).toHaveLength(3);
  });

  it('starts the backoff over after a stable connection', () => {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
    const { network, session } = setup();
    session.resume(MOCK_ROOM_CODE);
    network.latest().drop();
    vi.advanceTimersByTime(500);
    network.latest().open();
    vi.advanceTimersByTime(STABLE_CONNECTION_MS);

    network.latest().drop();
    vi.advanceTimersByTime(500);

    expect(network.sockets).toHaveLength(3);
  });

  it.each([
    'invalid_token',
    'room_not_found',
    'player_not_found',
    'wrong_phase',
    'kicked',
  ] as const)('forgets the membership when the rejoin fails with %s', (code) => {
    const { network, state } = online();
    network.latest().drop();
    vi.advanceTimersByTime(500);
    network.latest().open();

    network.latest().receive(errorEvent(code));
    vi.runAllTimers();

    expect(state()).toMatchObject({ connection: 'idle', snapshot: null, lastError: { code } });
    expect(stored()).toBeNull();
    expect(network.sockets).toHaveLength(2);
  });

  it('stops a TV join against a deleted room, keeping any stored token', () => {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
    const { network, session, state } = setup();
    session.joinTv(MOCK_ROOM_CODE);
    network.latest().open();

    network.latest().receive(errorEvent('wrong_phase'));
    vi.runAllTimers();

    expect(network.sockets).toHaveLength(1);
    expect(state()).toMatchObject({ connection: 'idle', lastError: { code: 'wrong_phase' } });
    expect(stored()).not.toBeNull();
  });

  it('keeps the membership and retries after a server error', () => {
    const { network, state } = online();
    network.latest().drop();
    vi.advanceTimersByTime(500);
    network.latest().open();

    network.latest().receive(errorEvent('internal_error'));
    vi.advanceTimersByTime(1000);

    expect(state().connection).toBe('reconnecting');
    expect(network.sockets).toHaveLength(3);
    expect(stored()).not.toBeNull();
  });

  it('still reconnects when storage is unavailable', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const network = createMockNetwork();
    const session = createRoomSession({
      transport: network.transport,
      credentials: createCredentialStore(blocked),
    });
    session.createRoom({ name: 'Sofie', emoji: '🦊' });
    network.latest().open();
    network.latest().receive(joinedEvent('LOBBY'));

    network.latest().drop();
    vi.advanceTimersByTime(500);
    network.latest().open();

    expect(network.latest().sent).toEqual([reconnect]);
    expect(session.getPlayerToken()).toBe(MOCK_PLAYER_TOKEN);
    session.leave();
    expect(session.resume(MOCK_ROOM_CODE)).toBe(false);
  });
});

describe('page lifecycle', () => {
  function setVisibility(value: DocumentVisibilityState) {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(value);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  function bound() {
    const context = online();
    const unbind = bindPageLifecycle(context.session);
    return { ...context, unbind };
  }

  afterEach(() => vi.restoreAllMocks());

  it('rejoins at once when a disconnected tab becomes visible', () => {
    const { network, unbind } = bound();
    setVisibility('hidden');
    network.latest().drop();

    setVisibility('visible');
    network.latest().open();

    expect(network.sockets).toHaveLength(2);
    expect(network.latest().sent).toEqual([reconnect]);
    unbind();
  });

  it('replaces a seemingly open socket after a long absence, not a short one', () => {
    const { network, state, unbind } = bound();
    setVisibility('hidden');
    vi.advanceTimersByTime(1000);
    setVisibility('visible');
    expect(network.sockets).toHaveLength(1);

    setVisibility('hidden');
    vi.advanceTimersByTime(STALE_AFTER_HIDDEN_MS);
    setVisibility('visible');

    expect(network.sockets).toHaveLength(2);
    expect(network.sockets[0]?.closed).toBe(true);
    expect(state().connection).toBe('reconnecting');
    unbind();
  });

  it('replaces the socket when restored from the back/forward cache', () => {
    const { network, unbind } = bound();
    const pageShow = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

    pageShow(false);
    expect(network.sockets).toHaveLength(1);
    pageShow(true);
    expect(network.sockets).toHaveLength(2);
    expect(network.sockets[0]?.closed).toBe(true);

    unbind();
    pageShow(true);
    expect(network.sockets).toHaveLength(2);
  });

  it('replaces the socket when the network returns', () => {
    const { network, unbind } = bound();

    window.dispatchEvent(new Event('online'));
    unbind();
    window.dispatchEvent(new Event('online'));

    expect(network.sockets).toHaveLength(2);
  });
});

describe('getPlayerToken', () => {
  it('returns the current membership token, which stays out of the room state', () => {
    const { session, state } = online();

    expect(session.getPlayerToken()).toBe(MOCK_PLAYER_TOKEN);
    expect(session.getPlayerToken(MOCK_ROOM_CODE)).toBe(MOCK_PLAYER_TOKEN);
    expect(session.getPlayerToken('ABCD')).toBeNull();
    expect(JSON.stringify(state())).not.toContain(MOCK_PLAYER_TOKEN);

    session.leave();
    expect(session.getPlayerToken()).toBeNull();
    expect(session.getPlayerToken(MOCK_ROOM_CODE)).toBeNull();
  });

  it('keeps this tab on its own token when another tab overwrites storage', () => {
    const { session } = online();
    window.localStorage.setItem(
      CREDENTIALS_KEY,
      JSON.stringify({ ...credentials, playerToken: 'another-tabs-token-1' }),
    );

    expect(session.getPlayerToken()).toBe(MOCK_PLAYER_TOKEN);
  });

  it('finds the stored token of a named room from a TV tab', () => {
    window.localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
    const { session } = setup();

    expect(session.getPlayerToken()).toBeNull();
    expect(session.getPlayerToken(MOCK_ROOM_CODE)).toBe(MOCK_PLAYER_TOKEN);
    expect(session.getPlayerToken('ABCD')).toBeNull();
  });
});

describe('commands and endings', () => {
  it('sends commands only while online', () => {
    const { network, session } = online();

    expect(session.send({ type: 'ready', ready: true })).toBe(true);
    network.latest().drop();
    expect(session.send({ type: 'ready', ready: false })).toBe(false);
  });

  it('keeps the connection after an error that answers a command', () => {
    const { network, state } = online();

    network.latest().receive(errorEvent('not_enough_players'));

    expect(state()).toMatchObject({
      connection: 'online',
      lastError: { code: 'not_enough_players' },
    });
    expect(network.latest().closed).toBe(false);
  });

  it('forgets the membership when kicked', () => {
    const { network, state } = online();

    network.latest().receive(errorEvent('kicked'));

    expect(state()).toMatchObject({ connection: 'idle', snapshot: null });
    expect(stored()).toBeNull();
  });

  it('stops for good when the room is deleted', () => {
    const { network, state } = online();

    network.latest().receive({ type: 'room_deleted', reason: 'host' });
    vi.runAllTimers();

    expect(state()).toMatchObject({ connection: 'idle', deletedReason: 'host' });
    expect(state().snapshot?.phase).toBe('ROOM_DELETED');
    expect(network.sockets).toHaveLength(1);
    expect(stored()).toBeNull();
  });

  it('leave disconnects and forgets', () => {
    const { network, session, state } = online();

    session.leave();
    vi.runAllTimers();

    expect(network.latest().closed).toBe(true);
    expect(state().snapshot).toBeNull();
    expect(stored()).toBeNull();
  });

  it('ignores messages that do not match the contract', () => {
    const { network, state } = online();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = state();

    network.latest().listener.message('not json');
    network.latest().listener.message(JSON.stringify({ type: 'nope' }));

    expect(state()).toBe(before);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
