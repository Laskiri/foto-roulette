import { describe, expect, it } from 'vitest';
import {
  WS_PATH,
  parseClientEvent,
  ErrorCodeSchema,
  parseServerEvent,
  type ClientEvent,
  type AutoAdvance,
  type ClientEventType,
  type FinalResults,
  type Reveal,
  type RoomSnapshot,
  type Scoreboard,
  type ServerEvent,
  type ServerEventType,
} from './events.js';

const roomCode = 'K7P4';
const playerToken = 'player-token-0123456789';
const roundToken = 'round-token-0123456789';

const autoAdvance: AutoAdvance = { paused: false, autoAdvanceAt: 5000 };

const reveal: Reveal = {
  roundNumber: 1,
  roundCount: 15,
  roundToken,
  ownerPlayerId: 'p2',
  isPlanted: true,
  results: [
    {
      playerId: 'p1',
      outcome: 'correct',
      guessedPlayerId: 'p2',
      reactionMs: 1600,
      points: { base: 500, speed: 270, streak: 100, bluff: 0, total: 870 },
    },
    {
      playerId: 'p3',
      outcome: 'timeout',
      guessedPlayerId: null,
      reactionMs: null,
      points: { base: 0, speed: 0, streak: 0, bluff: 0, total: 0 },
    },
  ],
  autoAdvance,
};

const scoreboard: Scoreboard = {
  roundNumber: 1,
  roundCount: 15,
  entries: [{ playerId: 'p1', rank: 1, previousRank: null, score: 870, delta: 870, streak: 1 }],
  autoAdvance: { paused: true, autoAdvanceAt: null },
};

const finalResults: FinalResults = {
  rankings: [{ playerId: 'p1', rank: 1, score: 8940, maxStreak: 6 }],
  superlatives: [
    { id: 'lightning', playerId: 'p1', value: 1400 },
    { id: 'most_mysterious', playerId: null, value: null },
  ],
  replay: [
    {
      roundNumber: 1,
      roundToken,
      ownerPlayerId: 'p2',
      isPlanted: false,
      accuracyPercent: 33.3,
      fastestGuesser: { playerId: 'p1', reactionMs: 1600 },
    },
  ],
};

const snapshot: RoomSnapshot = {
  serverTs: 1000,
  roomCode,
  phase: 'ROUND_ACTIVE',
  settings: { roundCount: 15, answerSeconds: 5, plantMode: false },
  players: [
    {
      id: 'p1',
      name: 'Sofie',
      emoji: '🦊',
      colorIndex: 0,
      isHost: true,
      connected: true,
      photosReady: true,
      photoCount: 16,
      score: 870,
      streak: 1,
      maxStreak: 1,
    },
  ],
  photoPoolSize: 16,
  you: { playerId: 'p1', photos: [{ photoId: 'ph_1', planted: false }] },
  hostControls: false,
  game: { roundNumber: 2, roundCount: 15, roundCountAdjusted: false },
  round: {
    roundToken,
    roundStartTs: 1000,
    roundEndTs: 6000,
    guessedPlayerIds: ['p1'],
    eligibleCount: 1,
    yourGuess: 'p1',
    youOwnPhoto: false,
  },
  reveal: null,
  scoreboard: null,
  finalResults: null,
};

interface Fixture<Event> {
  valid: Event[];
  invalid: unknown[];
}

type Fixtures<Event extends { type: string }, Type extends Event['type']> = {
  [Key in Type]: Fixture<Extract<Event, { type: Key }>>;
};

/** Events without a payload: valid bare, invalid with an extra key. */
function bare<Type extends string>(type: Type) {
  return { valid: [{ type }], invalid: [{ type, extra: 1 }] };
}

const clientFixtures: Fixtures<ClientEvent, ClientEventType> = {
  create_room: {
    valid: [
      { type: 'create_room', name: 'Sofie', emoji: '🦊' },
      { type: 'create_room', name: 'Sofie', emoji: '🦊', settings: { roundCount: 20 } },
    ],
    invalid: [
      { type: 'create_room', name: '', emoji: '🦊' },
      { type: 'create_room', name: 'Sofie', emoji: 'x' },
      { type: 'create_room', name: 'Sofie', emoji: '🦊', settings: { roundCount: 11 } },
    ],
  },
  join_room: {
    valid: [
      { type: 'join_room', role: 'player', roomCode, name: 'Mikkel', emoji: '🐼' },
      { type: 'join_room', role: 'tv', roomCode },
      { type: 'join_room', role: 'tv', roomCode, playerToken },
    ],
    invalid: [
      { type: 'join_room', role: 'player', roomCode },
      { type: 'join_room', role: 'tv', roomCode, name: 'TV' },
      { type: 'join_room', role: 'tv', roomCode, playerToken: 'short' },
      { type: 'join_room', role: 'player', roomCode, name: 'Mikkel', emoji: '🐼', playerToken },
      { type: 'join_room', role: 'admin', roomCode },
      { type: 'join_room', role: 'tv', roomCode: 'nope' },
    ],
  },
  reconnect: {
    valid: [{ type: 'reconnect', roomCode, playerToken }],
    invalid: [
      { type: 'reconnect', roomCode },
      { type: 'reconnect', roomCode, playerToken: 'short' },
    ],
  },
  update_settings: {
    valid: [{ type: 'update_settings', settings: { answerSeconds: 7 } }],
    invalid: [
      { type: 'update_settings' },
      { type: 'update_settings', settings: { answerSeconds: 8 } },
    ],
  },
  ready: {
    valid: [{ type: 'ready', ready: true }],
    invalid: [{ type: 'ready' }, { type: 'ready', ready: 1 }],
  },
  photo_ready: {
    valid: [{ type: 'photo_ready', roundToken }],
    invalid: [{ type: 'photo_ready' }, { type: 'photo_ready', roundToken: '../x' }],
  },
  guess: {
    valid: [{ type: 'guess', roundToken, guessedPlayerId: 'p2' }],
    invalid: [
      { type: 'guess', roundToken },
      { type: 'guess', roundToken, guessedPlayerId: '' },
    ],
  },
  host_start_game: bare('host_start_game'),
  host_kick_player: {
    valid: [{ type: 'host_kick_player', playerId: 'p2' }],
    invalid: [{ type: 'host_kick_player' }],
  },
  host_pause: bare('host_pause'),
  host_resume: bare('host_resume'),
  host_next: bare('host_next'),
  host_play_again: bare('host_play_again'),
  host_delete_room: bare('host_delete_room'),
  leave_room: bare('leave_room'),
  ping: {
    valid: [
      { type: 'ping', nonce: 'a1' },
      { type: 'ping', nonce: 'x'.repeat(32) },
    ],
    invalid: [
      { type: 'ping' },
      { type: 'ping', nonce: '' },
      { type: 'ping', nonce: 'x'.repeat(33) },
      { type: 'ping', nonce: 42 },
    ],
  },
};

const serverFixtures: Fixtures<ServerEvent, ServerEventType> = {
  room_joined: {
    valid: [
      { type: 'room_joined', role: 'player', playerId: 'p1', playerToken, snapshot },
      {
        type: 'room_joined',
        role: 'tv',
        hostControls: false,
        snapshot: { ...snapshot, you: null },
      },
      {
        type: 'room_joined',
        role: 'tv',
        hostControls: true,
        snapshot: { ...snapshot, you: null, hostControls: true },
      },
    ],
    invalid: [
      { type: 'room_joined', role: 'player', snapshot },
      { type: 'room_joined', role: 'tv', hostControls: false },
      { type: 'room_joined', role: 'tv', snapshot },
    ],
  },
  room_snapshot: {
    valid: [
      { type: 'room_snapshot', snapshot },
      { type: 'room_snapshot', snapshot: { ...snapshot, phase: 'ROUND_REVEAL', reveal } },
      { type: 'room_snapshot', snapshot: { ...snapshot, phase: 'SCOREBOARD', scoreboard } },
      { type: 'room_snapshot', snapshot: { ...snapshot, phase: 'FINAL_RESULTS', finalResults } },
    ],
    invalid: [
      { type: 'room_snapshot', snapshot: { ...snapshot, phase: 'PAUSED' } },
      { type: 'room_snapshot', snapshot: { ...snapshot, round: undefined } },
      { type: 'room_snapshot', snapshot: { ...snapshot, hostControls: undefined } },
      {
        type: 'room_snapshot',
        snapshot: { ...snapshot, round: { ...snapshot.round, eligibleCount: undefined } },
      },
      {
        type: 'room_snapshot',
        snapshot: { ...snapshot, round: { ...snapshot.round, youOwnPhoto: undefined } },
      },
      {
        type: 'room_snapshot',
        snapshot: { ...snapshot, round: { ...snapshot.round, youOwnPhoto: 'yes' } },
      },
      {
        type: 'room_snapshot',
        snapshot: {
          ...snapshot,
          you: {
            playerId: 'p1',
            photos: Array.from({ length: 31 }, (_, i) => ({ photoId: `ph_${i}`, planted: false })),
          },
        },
      },
      { type: 'room_snapshot', snapshot: { ...snapshot, players: [{ id: 'p1' }] } },
    ],
  },
  round_prepare: {
    valid: [
      { type: 'round_prepare', roundNumber: 1, roundCount: 15, roundToken, youOwnPhoto: true },
      { type: 'round_prepare', roundNumber: 1, roundCount: 15, roundToken, youOwnPhoto: false },
    ],
    invalid: [
      { type: 'round_prepare', roundNumber: 0, roundCount: 15, roundToken, youOwnPhoto: false },
      { type: 'round_prepare', roundNumber: 1, roundCount: 15, roundToken },
      { type: 'round_prepare', roundNumber: 1, roundCount: 15, roundToken, youOwnPhoto: 1 },
    ],
  },
  round_active: {
    valid: [
      {
        type: 'round_active',
        roundToken,
        roundStartTs: 1000,
        roundEndTs: 6000,
        eligibleCount: 5,
        youOwnPhoto: false,
      },
      {
        type: 'round_active',
        roundToken,
        roundStartTs: 1000,
        roundEndTs: 6000,
        eligibleCount: 0,
        youOwnPhoto: true,
      },
    ],
    invalid: [
      { type: 'round_active', roundToken, roundStartTs: 1000, roundEndTs: 6000, eligibleCount: 0 },
      {
        type: 'round_active',
        roundToken,
        roundStartTs: 1000,
        roundEndTs: 6000,
        eligibleCount: -1,
        youOwnPhoto: false,
      },
      {
        type: 'round_active',
        roundToken,
        roundStartTs: 1000,
        roundEndTs: 6000,
        eligibleCount: 0,
        youOwnPhoto: 'true',
      },
    ],
  },
  pong: {
    valid: [{ type: 'pong', nonce: 'a1' }],
    invalid: [
      { type: 'pong' },
      { type: 'pong', nonce: '' },
      { type: 'pong', nonce: 'x'.repeat(33) },
    ],
  },
  guess_accepted: {
    valid: [{ type: 'guess_accepted', roundToken, guessedPlayerId: 'p2' }],
    invalid: [{ type: 'guess_accepted', roundToken }],
  },
  guess_progress: {
    valid: [{ type: 'guess_progress', roundToken, guessedPlayerIds: ['p1'], eligibleCount: 6 }],
    invalid: [{ type: 'guess_progress', roundToken, guessedPlayerIds: ['p1'], eligibleCount: -1 }],
  },
  round_reveal: {
    valid: [{ type: 'round_reveal', reveal }],
    invalid: [{ type: 'round_reveal', reveal: { ...reveal, ownerPlayerId: undefined } }],
  },
  scoreboard: {
    valid: [{ type: 'scoreboard', scoreboard }],
    invalid: [{ type: 'scoreboard', scoreboard: { ...scoreboard, entries: [{ rank: 0 }] } }],
  },
  auto_advance_changed: {
    valid: [{ type: 'auto_advance_changed', autoAdvance }],
    invalid: [
      { type: 'auto_advance_changed', autoAdvance: { paused: true } },
      { type: 'auto_advance_changed', autoAdvance: { paused: true, autoAdvanceAt: 5000 } },
      { type: 'auto_advance_changed', autoAdvance: { paused: false, autoAdvanceAt: null } },
    ],
  },
  final_results: {
    valid: [{ type: 'final_results', finalResults }],
    invalid: [
      {
        type: 'final_results',
        finalResults: {
          ...finalResults,
          superlatives: [{ id: 'best', playerId: null, value: null }],
        },
      },
      {
        type: 'final_results',
        finalResults: {
          ...finalResults,
          superlatives: [{ id: 'lightning', playerId: null, value: 0 }],
        },
      },
      {
        type: 'final_results',
        finalResults: {
          ...finalResults,
          superlatives: [{ id: 'lightning', playerId: 'p1', value: null }],
        },
      },
      {
        type: 'final_results',
        finalResults: {
          ...finalResults,
          replay: Array.from({ length: 21 }, () => finalResults.replay[0]),
        },
      },
    ],
  },
  room_deleted: {
    valid: [{ type: 'room_deleted', reason: 'host' }],
    invalid: [{ type: 'room_deleted', reason: 'bored' }],
  },
  error: {
    valid: [{ type: 'error', code: 'room_full', message: 'Room is full' }],
    invalid: [{ type: 'error', code: 'oops', message: '' }],
  },
};

describe.each([
  { direction: 'client', parse: parseClientEvent, fixtures: clientFixtures },
  { direction: 'server', parse: parseServerEvent, fixtures: serverFixtures },
])('$direction events', ({ parse, fixtures }) => {
  describe.each(Object.entries<Fixture<unknown>>(fixtures))('%s', (_type, { valid, invalid }) => {
    it.each(valid.map((event) => ({ event })))('round-trips $event', ({ event }) => {
      const result = parse(JSON.parse(JSON.stringify(event)));
      expect(result.error).toBeUndefined();
      expect(result.data).toEqual(event);
    });

    it.each(invalid.map((event) => ({ event })))('rejects $event', ({ event }) => {
      expect(parse(event).success).toBe(false);
    });
  });

  it.each([null, 'guess', {}, { type: 'unknown' }])('rejects %o', (input) => {
    expect(parse(input).success).toBe(false);
  });
});

describe('error codes added for the server', () => {
  it.each(['player_still_connected', 'not_joined', 'already_joined'])(
    'round-trips the %s code in a server error',
    (code) => {
      const event = { type: 'error', code, message: 'nope' };
      const result = parseServerEvent(JSON.parse(JSON.stringify(event)));
      expect(result.error).toBeUndefined();
      expect(result.data).toEqual(event);
      expect(ErrorCodeSchema.parse(code)).toBe(code);
    },
  );
});

describe('heartbeat and leave', () => {
  it('exposes the WebSocket path as /ws', () => {
    expect(WS_PATH).toBe('/ws');
  });

  it('echoes the ping nonce in the pong', () => {
    const ping = parseClientEvent({ type: 'ping', nonce: 'n-42' });
    expect(ping.success).toBe(true);
    const pong = parseServerEvent({ type: 'pong', nonce: 'n-42' });
    expect(pong.data).toEqual({ type: 'pong', nonce: 'n-42' });
  });

  it('rejects leave_room with a payload', () => {
    expect(parseClientEvent({ type: 'leave_room', playerId: 'p1' }).success).toBe(false);
  });
});

describe('unknown keys', () => {
  it('are stripped from the settings in a snapshot', () => {
    const result = parseServerEvent({
      type: 'room_snapshot',
      snapshot: { ...snapshot, settings: { ...snapshot.settings, theme: 'nordic' } },
    });
    expect(result.data).toStrictEqual({ type: 'room_snapshot', snapshot });
  });

  it('are rejected in client-sent settings', () => {
    const settings = { theme: 'nordic' };
    expect(parseClientEvent({ type: 'update_settings', settings }).success).toBe(false);
  });

  it('are stripped from server events', () => {
    const result = parseServerEvent({ type: 'room_deleted', reason: 'idle', extra: 1 });
    expect(result.data).toEqual({ type: 'room_deleted', reason: 'idle' });
  });
});

describe('youOwnPhoto', () => {
  const roundPrepare = {
    type: 'round_prepare',
    roundNumber: 1,
    roundCount: 15,
    roundToken,
  } as const;
  const roundActive = {
    type: 'round_active',
    roundToken,
    roundStartTs: 1000,
    roundEndTs: 6000,
    eligibleCount: 3,
  } as const;

  /** Serialises and parses, as the socket does, so the value must survive the wire. */
  function wireRoundTrip(event: unknown) {
    return parseServerEvent(JSON.parse(JSON.stringify(event)));
  }

  it.each([true, false])('round-trips round_prepare with youOwnPhoto %s', (youOwnPhoto) => {
    const result = wireRoundTrip({ ...roundPrepare, youOwnPhoto });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ ...roundPrepare, youOwnPhoto });
  });

  it.each([true, false])('round-trips round_active with youOwnPhoto %s', (youOwnPhoto) => {
    const result = wireRoundTrip({ ...roundActive, youOwnPhoto });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ ...roundActive, youOwnPhoto });
  });

  it.each([true, false])('round-trips the snapshot round with youOwnPhoto %s', (youOwnPhoto) => {
    const round = { ...snapshot.round!, youOwnPhoto };
    const result = wireRoundTrip({ type: 'room_snapshot', snapshot: { ...snapshot, round } });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ type: 'room_snapshot', snapshot: { ...snapshot, round } });
  });

  it('is required, so a server cannot omit it and leave the client guessing', () => {
    expect(parseServerEvent(roundPrepare).success).toBe(false);
    expect(parseServerEvent(roundActive).success).toBe(false);
  });

  it('carries no owner id in round_prepare or round_active', () => {
    const prepared = wireRoundTrip({ ...roundPrepare, youOwnPhoto: true });
    const active = wireRoundTrip({ ...roundActive, youOwnPhoto: true });
    expect(prepared.success).toBe(true);
    expect(active.success).toBe(true);
    expect(prepared.data).not.toHaveProperty('ownerPlayerId');
    expect(active.data).not.toHaveProperty('ownerPlayerId');
  });
});
