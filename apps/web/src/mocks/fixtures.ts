// One valid room state per phase, for screen development and tests.
import {
  DEFAULT_ROOM_SETTINGS,
  type Player,
  type RoomPhase,
  type RoomSnapshot,
} from '@foto-roulette/shared';

export const MOCK_ROOM_CODE = 'K7P4';
export const MOCK_PLAYER_TOKEN = 'mock-player-token-0001';
export const MOCK_ROUND_TOKEN = 'mock-round-token-0007';

/**
 * Who the snapshot is tailored to: the host (Sofie), another player (Mads), a plain TV or a TV
 * opened by the host.
 */
export type MockViewer = 'host' | 'guest' | 'tv' | 'host-tv';

const roster = [
  ['p1', 'Sofie', '🦊'],
  ['p2', 'Mads', '🐼'],
  ['p3', 'Freja', '🦄'],
  ['p4', 'Oliver', '🐙'],
  ['p5', 'Emma', '🐸'],
  ['p6', 'Noah', '🦁'],
] as const;

const scores = [4200, 3900, 3100, 2800, 1900, 1200];

function players(phase: RoomPhase): Player[] {
  const inGame = phase !== 'LOBBY';
  return roster.map(([id, name, emoji], index) => {
    // In the lobby the last two are still picking photos.
    const ready = inGame || index < 4;
    return {
      id,
      name,
      emoji,
      colorIndex: index,
      isHost: index === 0,
      connected: true,
      photosReady: ready,
      photoCount: ready ? 16 : 0,
      score: inGame ? (scores[index] ?? 0) : 0,
      streak: inGame && index < 2 ? 2 : 0,
      maxStreak: inGame ? Math.max(4 - index, 1) : 0,
    };
  });
}

function reveal(now: number): NonNullable<RoomSnapshot['reveal']> {
  return {
    roundNumber: 7,
    roundCount: 15,
    roundToken: MOCK_ROUND_TOKEN,
    ownerPlayerId: 'p3',
    isPlanted: false,
    results: roster
      .filter(([id]) => id !== 'p3')
      .map(([id], index) => {
        const outcome = (['correct', 'correct', 'wrong', 'correct', 'timeout'] as const)[index]!;
        const base = outcome === 'correct' ? 500 : 0;
        const speed = outcome === 'correct' ? 300 - index * 50 : 0;
        return {
          playerId: id,
          outcome,
          guessedPlayerId: outcome === 'timeout' ? null : outcome === 'correct' ? 'p3' : 'p1',
          reactionMs: outcome === 'timeout' ? null : 1200 + index * 400,
          points: { base, speed, streak: 0, bluff: 0, total: base + speed },
        };
      }),
    autoAdvance: { paused: false, autoAdvanceAt: now + 8000 },
  };
}

function scoreboard(now: number): NonNullable<RoomSnapshot['scoreboard']> {
  return {
    roundNumber: 7,
    roundCount: 15,
    entries: roster.map(([id], index) => ({
      playerId: id,
      rank: index + 1,
      previousRank: index === 0 ? 2 : index === 1 ? 1 : index + 1,
      score: scores[index] ?? 0,
      delta: index === 0 ? 800 : 0,
      streak: index < 2 ? 2 : 0,
    })),
    autoAdvance: { paused: false, autoAdvanceAt: now + 6000 },
  };
}

function finalResults(): NonNullable<RoomSnapshot['finalResults']> {
  return {
    rankings: roster.map(([id], index) => ({
      playerId: id,
      rank: index + 1,
      score: scores[index] ?? 0,
      maxStreak: Math.max(4 - index, 1),
    })),
    superlatives: [
      { id: 'lightning', playerId: 'p2', value: 1340 },
      { id: 'unstoppable', playerId: 'p1', value: 4 },
      { id: 'master_detective', playerId: 'p1', value: 80 },
      { id: 'most_mysterious', playerId: null, value: null },
    ],
    replay: [
      {
        roundNumber: 1,
        roundToken: 'mock-round-token-0001',
        ownerPlayerId: 'p4',
        isPlanted: false,
        accuracyPercent: 60,
        fastestGuesser: { playerId: 'p2', reactionMs: 1100 },
      },
      {
        roundNumber: 2,
        roundToken: 'mock-round-token-0002',
        ownerPlayerId: 'p6',
        isPlanted: true,
        accuracyPercent: 0,
        fastestGuesser: null,
      },
    ],
  };
}

/** The state of `phase`. `now` anchors the timers, so countdowns run in the browser. */
export function mockSnapshot(
  phase: RoomPhase,
  { viewer = 'host', now = Date.now() }: { viewer?: MockViewer; now?: number } = {},
): RoomSnapshot {
  const isTv = viewer === 'tv' || viewer === 'host-tv';
  const all = players(phase);
  const inRound = phase === 'ROUND_PREPARE' || phase === 'ROUND_ACTIVE';
  const active = phase === 'ROUND_ACTIVE';
  return {
    serverTs: now,
    roomCode: MOCK_ROOM_CODE,
    phase,
    settings: { ...DEFAULT_ROOM_SETTINGS },
    players: all,
    photoPoolSize: phase === 'ROOM_DELETED' ? 0 : all.reduce((sum, p) => sum + p.photoCount, 0),
    you: isTv
      ? null
      : {
          playerId: viewer === 'host' ? 'p1' : 'p2',
          photos:
            phase === 'ROOM_DELETED'
              ? []
              : Array.from({ length: 16 }, (_, i) => ({ photoId: `photo-${i}`, planted: i === 0 })),
        },
    hostControls: viewer === 'host-tv' && phase !== 'ROOM_DELETED',
    game:
      phase === 'LOBBY' || phase === 'ROOM_DELETED'
        ? null
        : { roundNumber: 7, roundCount: 15, roundCountAdjusted: false },
    round: inRound
      ? {
          roundToken: MOCK_ROUND_TOKEN,
          roundStartTs: active ? now : null,
          roundEndTs: active ? now + DEFAULT_ROOM_SETTINGS.answerSeconds * 1000 : null,
          guessedPlayerIds: active ? ['p4', 'p5'] : [],
          eligibleCount: 5,
          yourGuess: null,
        }
      : null,
    reveal: phase === 'ROUND_REVEAL' ? reveal(now) : null,
    scoreboard: phase === 'SCOREBOARD' ? scoreboard(now) : null,
    finalResults: phase === 'FINAL_RESULTS' ? finalResults() : null,
  };
}
