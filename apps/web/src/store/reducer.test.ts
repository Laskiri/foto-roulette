import { RoomSnapshotSchema, type RoomPhase, type ServerEvent } from '@foto-roulette/shared';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_PLAYER_TOKEN, MOCK_ROUND_TOKEN, mockSnapshot } from '../mocks/fixtures';
import { makeRoundActiveEvent, makeRoundPrepareEvent } from '../mocks/roundFixtures';
import { initialRoomState, roomReducer, type RoomState } from './reducer';
import { createRoomStore } from './store';

const NOW = 1_800_000_000_000;
const snapshotOf = (phase: RoomPhase) => mockSnapshot(phase, { now: NOW });

function apply(state: RoomState, event: ServerEvent, receivedAt = NOW): RoomState {
  const next = roomReducer(state, { type: 'server', event, receivedAt });
  // Whatever an event does, the result must still be a valid snapshot.
  if (next.snapshot) expect(RoomSnapshotSchema.parse(next.snapshot)).toEqual(next.snapshot);
  return next;
}

function joined(phase: RoomPhase): RoomState {
  return apply(initialRoomState, {
    type: 'room_joined',
    role: 'player',
    playerId: 'p1',
    playerToken: MOCK_PLAYER_TOKEN,
    snapshot: snapshotOf(phase),
  });
}

const otherToken = 'another-round-token-1';

describe('roomReducer', () => {
  it('room_joined takes the identity, snapshot and server clock, and clears errors', () => {
    const failed: RoomState = { ...initialRoomState, lastError: { code: 'name_taken' } };

    const state = apply(
      failed,
      {
        type: 'room_joined',
        role: 'player',
        playerId: 'p1',
        playerToken: MOCK_PLAYER_TOKEN,
        snapshot: snapshotOf('LOBBY'),
      },
      NOW - 250,
    );

    expect(state.identity).toEqual({ role: 'player', playerId: 'p1' });
    expect(state.snapshot?.phase).toBe('LOBBY');
    expect(state.serverOffsetMs).toBe(250);
    expect(state.lastError).toBeNull();
    expect(JSON.stringify(state)).not.toContain(MOCK_PLAYER_TOKEN);
  });

  it('room_joined as TV', () => {
    const snapshot = mockSnapshot('LOBBY', { viewer: 'host-tv', now: NOW });

    const state = apply(initialRoomState, {
      type: 'room_joined',
      role: 'tv',
      hostControls: true,
      snapshot,
    });

    expect(state.identity).toEqual({ role: 'tv' });
    expect(state.snapshot?.hostControls).toBe(true);
  });

  it('room_snapshot replaces the state, but only after joining', () => {
    const event: ServerEvent = { type: 'room_snapshot', snapshot: snapshotOf('SCOREBOARD') };

    expect(apply(initialRoomState, event)).toBe(initialRoomState);
    expect(apply(joined('LOBBY'), event).snapshot).toEqual(snapshotOf('SCOREBOARD'));
  });

  it('round_prepare starts a round and clears the previous phase', () => {
    const state = apply(
      joined('SCOREBOARD'),
      makeRoundPrepareEvent({ roundNumber: 8, roundToken: otherToken }),
    );

    expect(state.snapshot).toMatchObject({
      phase: 'ROUND_PREPARE',
      game: { roundNumber: 8, roundCount: 15, roundCountAdjusted: false },
      round: {
        roundToken: otherToken,
        roundStartTs: null,
        yourGuess: null,
        eligibleCount: 5,
        youOwnPhoto: false,
      },
      scoreboard: null,
      reveal: null,
    });
  });

  it.each([true, false])('round_prepare records youOwnPhoto %s', (youOwnPhoto) => {
    const state = apply(
      joined('SCOREBOARD'),
      makeRoundPrepareEvent({ roundToken: otherToken, youOwnPhoto }),
    );

    expect(state.snapshot?.round).toMatchObject({ roundToken: otherToken, youOwnPhoto });
  });

  it('round_prepare from the lobby notices a lowered round count', () => {
    const state = apply(
      joined('LOBBY'),
      makeRoundPrepareEvent({ roundNumber: 1, roundCount: 12, roundToken: otherToken }),
    );

    expect(state.snapshot?.game?.roundCountAdjusted).toBe(true);
  });

  it('round_active starts the timer of the prepared round', () => {
    const before = joined('ROUND_PREPARE');
    const event = makeRoundActiveEvent({
      roundStartTs: NOW,
      roundEndTs: NOW + 5000,
      eligibleCount: 3,
    });

    expect(apply(before, { ...event, roundToken: otherToken })).toBe(before);
    expect(apply(before, event).snapshot).toMatchObject({
      phase: 'ROUND_ACTIVE',
      round: { roundStartTs: NOW, roundEndTs: NOW + 5000, eligibleCount: 3 },
    });
  });

  it.each([true, false])('round_active records youOwnPhoto %s', (youOwnPhoto) => {
    const state = apply(joined('ROUND_PREPARE'), makeRoundActiveEvent({ youOwnPhoto }));

    expect(state.snapshot?.round).toMatchObject({ youOwnPhoto });
  });

  it('guess_accepted records the own guess for the running round only', () => {
    const before = joined('ROUND_ACTIVE');
    const event: ServerEvent = {
      type: 'guess_accepted',
      roundToken: MOCK_ROUND_TOKEN,
      guessedPlayerId: 'p3',
    };

    expect(apply(before, { ...event, roundToken: otherToken })).toBe(before);
    expect(apply(before, event).snapshot?.round?.yourGuess).toBe('p3');
  });

  it('guess_progress updates who has guessed for the running round only', () => {
    const before = joined('ROUND_ACTIVE');
    const event: ServerEvent = {
      type: 'guess_progress',
      roundToken: MOCK_ROUND_TOKEN,
      guessedPlayerIds: ['p2', 'p4', 'p5'],
      eligibleCount: 4,
    };

    expect(apply(before, { ...event, roundToken: otherToken })).toBe(before);
    expect(apply(before, event).snapshot?.round).toMatchObject({
      guessedPlayerIds: ['p2', 'p4', 'p5'],
      eligibleCount: 4,
    });
  });

  it('round_reveal enters the reveal', () => {
    const reveal = snapshotOf('ROUND_REVEAL').reveal!;

    const state = apply(joined('ROUND_ACTIVE'), { type: 'round_reveal', reveal });

    expect(state.snapshot).toMatchObject({ phase: 'ROUND_REVEAL', reveal, round: null });
  });

  it('scoreboard enters the scoreboard and updates scores and streaks', () => {
    const scoreboard = snapshotOf('SCOREBOARD').scoreboard!;
    const [first, ...rest] = scoreboard.entries;
    const updated = { ...scoreboard, entries: [{ ...first!, score: 9000, streak: 7 }, ...rest] };

    const state = apply(joined('ROUND_REVEAL'), { type: 'scoreboard', scoreboard: updated });

    expect(state.snapshot).toMatchObject({ phase: 'SCOREBOARD', reveal: null });
    expect(state.snapshot?.players[0]).toMatchObject({ score: 9000, streak: 7, maxStreak: 7 });
  });

  it.each(['ROUND_REVEAL', 'SCOREBOARD'] as const)('auto_advance_changed pauses %s', (phase) => {
    const autoAdvance = { paused: true, autoAdvanceAt: null };

    const state = apply(joined(phase), { type: 'auto_advance_changed', autoAdvance });

    const target = phase === 'SCOREBOARD' ? state.snapshot?.scoreboard : state.snapshot?.reveal;
    expect(target?.autoAdvance).toEqual(autoAdvance);
  });

  it('auto_advance_changed is ignored in other phases', () => {
    const before = joined('LOBBY');

    expect(
      apply(before, {
        type: 'auto_advance_changed',
        autoAdvance: { paused: true, autoAdvanceAt: null },
      }),
    ).toBe(before);
  });

  it('final_results enters the finale and updates the totals', () => {
    const finalResults = snapshotOf('FINAL_RESULTS').finalResults!;
    const [first, ...rest] = finalResults.rankings;
    const updated = { ...finalResults, rankings: [{ ...first!, score: 12_000 }, ...rest] };

    const state = apply(joined('SCOREBOARD'), { type: 'final_results', finalResults: updated });

    expect(state.snapshot).toMatchObject({ phase: 'FINAL_RESULTS', scoreboard: null });
    expect(state.snapshot?.players[0]?.score).toBe(12_000);
  });

  it('room_deleted enters ROOM_DELETED without photos', () => {
    const state = apply(joined('ROUND_ACTIVE'), { type: 'room_deleted', reason: 'idle' });

    expect(state.deletedReason).toBe('idle');
    expect(state.snapshot).toMatchObject({
      phase: 'ROOM_DELETED',
      round: null,
      photoPoolSize: 0,
      you: { photos: [] },
    });
  });

  it('pong leaves the state alone', () => {
    const before = joined('LOBBY');

    expect(apply(before, { type: 'pong', nonce: 'n1' })).toBe(before);
  });

  it('error is recorded until cleared', () => {
    const state = apply(joined('LOBBY'), { type: 'error', code: 'not_host', message: 'no' });

    expect(state.lastError).toEqual({ code: 'not_host' });
    expect(roomReducer(state, { type: 'clear_error' }).lastError).toBeNull();
  });

  it('ignores incremental events before joining', () => {
    expect(apply(initialRoomState, makeRoundPrepareEvent({ roundToken: otherToken }))).toBe(
      initialRoomState,
    );
  });

  it('reset forgets the room but keeps the connection and error', () => {
    const state: RoomState = {
      ...joined('LOBBY'),
      connection: 'online',
      lastError: { code: 'kicked' },
    };

    expect(roomReducer(state, { type: 'reset' })).toEqual({
      ...initialRoomState,
      connection: 'online',
      lastError: { code: 'kicked' },
    });
  });
});

describe('createRoomStore', () => {
  it('notifies subscribers only on change', () => {
    const store = createRoomStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.dispatch({ type: 'connection', status: 'idle' });
    store.dispatch({ type: 'connection', status: 'online' });
    unsubscribe();
    store.dispatch({ type: 'connection', status: 'idle' });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().connection).toBe('idle');
  });
});
