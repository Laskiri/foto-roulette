// The room state: one pure reducer that folds server events into a single `RoomSnapshot`. A
// `room_joined` or `room_snapshot` replaces the snapshot; every other event patches it, so screens
// only ever read the snapshot shape.
import type {
  ErrorCode,
  PlayerId,
  RoomDeletedEvent,
  RoomSnapshot,
  ServerEvent,
} from '@foto-roulette/shared';

/**
 * - `idle`: no socket is wanted.
 * - `connecting`: opening the socket for a new create or join.
 * - `reconnecting`: restoring a room membership, until `room_joined` arrives.
 * - `online`: connected, and joined if a room was asked for.
 */
export type ConnectionStatus = 'idle' | 'connecting' | 'reconnecting' | 'online';

export type Identity = { role: 'player'; playerId: PlayerId } | { role: 'tv' };

/** `connection_lost` is local: the socket dropped before a create or join was answered. */
export type RoomErrorCode = ErrorCode | 'connection_lost';

export interface RoomState {
  connection: ConnectionStatus;
  identity: Identity | null;
  snapshot: RoomSnapshot | null;
  /** Server time minus local time in ms, from the latest snapshot. Add it to `Date.now()`. */
  serverOffsetMs: number;
  deletedReason: RoomDeletedEvent['reason'] | null;
  lastError: { code: RoomErrorCode } | null;
}

export const initialRoomState: RoomState = {
  connection: 'idle',
  identity: null,
  snapshot: null,
  serverOffsetMs: 0,
  deletedReason: null,
  lastError: null,
};

export type RoomAction =
  | { type: 'server'; event: ServerEvent; receivedAt: number }
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'error'; code: RoomErrorCode }
  | { type: 'clear_error' }
  /** Forgets the room, keeping the connection status and the last error. */
  | { type: 'reset' };

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'server':
      return applyServerEvent(state, action.event, action.receivedAt);
    case 'connection':
      return state.connection === action.status ? state : { ...state, connection: action.status };
    case 'error':
      return { ...state, lastError: { code: action.code } };
    case 'clear_error':
      return state.lastError ? { ...state, lastError: null } : state;
    case 'reset':
      return { ...initialRoomState, connection: state.connection, lastError: state.lastError };
  }
}

/** Fields that only one phase uses; cleared on every phase change. */
const NO_PHASE_DATA = { round: null, reveal: null, scoreboard: null, finalResults: null } as const;

function withSnapshot(
  state: RoomState,
  update: (snapshot: RoomSnapshot) => RoomSnapshot,
): RoomState {
  if (!state.snapshot) return state;
  const snapshot = update(state.snapshot);
  return snapshot === state.snapshot ? state : { ...state, snapshot };
}

function applyServerEvent(state: RoomState, event: ServerEvent, receivedAt: number): RoomState {
  switch (event.type) {
    case 'room_joined':
      return {
        ...state,
        identity:
          event.role === 'player' ? { role: 'player', playerId: event.playerId } : { role: 'tv' },
        snapshot: event.snapshot,
        serverOffsetMs: event.snapshot.serverTs - receivedAt,
        deletedReason: null,
        lastError: null,
      };

    case 'room_snapshot':
      // Without a `room_joined` first there is no membership to update.
      if (!state.identity) return state;
      return {
        ...state,
        snapshot: event.snapshot,
        serverOffsetMs: event.snapshot.serverTs - receivedAt,
      };

    case 'round_prepare':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        ...NO_PHASE_DATA,
        phase: 'ROUND_PREPARE',
        game: {
          roundNumber: event.roundNumber,
          roundCount: event.roundCount,
          // CONTRACT-GAP: `round_prepare` lacks `roundCountAdjusted`, so it is derived at the start.
          roundCountAdjusted:
            snapshot.game?.roundCountAdjusted ?? event.roundCount < snapshot.settings.roundCount,
        },
        round: {
          roundToken: event.roundToken,
          roundStartTs: null,
          roundEndTs: null,
          guessedPlayerIds: [],
          // CONTRACT-GAP: `round_prepare` lacks `eligibleCount`. Estimated as everyone connected
          // but the photo's owner until `round_active`.
          eligibleCount: Math.max(snapshot.players.filter((p) => p.connected).length - 1, 0),
          yourGuess: null,
          youOwnPhoto: event.youOwnPhoto,
        },
      }));

    case 'round_active':
      return withSnapshot(state, (snapshot) =>
        snapshot.round?.roundToken !== event.roundToken
          ? snapshot
          : {
              ...snapshot,
              phase: 'ROUND_ACTIVE',
              round: {
                ...snapshot.round,
                roundStartTs: event.roundStartTs,
                roundEndTs: event.roundEndTs,
                eligibleCount: event.eligibleCount,
                youOwnPhoto: event.youOwnPhoto,
              },
            },
      );

    case 'guess_accepted':
      return withSnapshot(state, (snapshot) =>
        snapshot.round?.roundToken !== event.roundToken
          ? snapshot
          : { ...snapshot, round: { ...snapshot.round, yourGuess: event.guessedPlayerId } },
      );

    case 'guess_progress':
      return withSnapshot(state, (snapshot) =>
        snapshot.round?.roundToken !== event.roundToken
          ? snapshot
          : {
              ...snapshot,
              round: {
                ...snapshot.round,
                guessedPlayerIds: event.guessedPlayerIds,
                eligibleCount: event.eligibleCount,
              },
            },
      );

    case 'round_reveal':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        ...NO_PHASE_DATA,
        phase: 'ROUND_REVEAL',
        game: gameAt(snapshot, event.reveal),
        reveal: event.reveal,
      }));

    case 'scoreboard':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        ...NO_PHASE_DATA,
        phase: 'SCOREBOARD',
        game: gameAt(snapshot, event.scoreboard),
        players: snapshot.players.map((player) => {
          const entry = event.scoreboard.entries.find((e) => e.playerId === player.id);
          return entry
            ? {
                ...player,
                score: entry.score,
                streak: entry.streak,
                maxStreak: Math.max(player.maxStreak, entry.streak),
              }
            : player;
        }),
        scoreboard: event.scoreboard,
      }));

    case 'auto_advance_changed':
      return withSnapshot(state, (snapshot) => {
        const { reveal, scoreboard } = snapshot;
        if (reveal) {
          return { ...snapshot, reveal: { ...reveal, autoAdvance: event.autoAdvance } };
        }
        if (scoreboard) {
          return { ...snapshot, scoreboard: { ...scoreboard, autoAdvance: event.autoAdvance } };
        }
        return snapshot;
      });

    case 'final_results':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        ...NO_PHASE_DATA,
        phase: 'FINAL_RESULTS',
        players: snapshot.players.map((player) => {
          const ranking = event.finalResults.rankings.find((r) => r.playerId === player.id);
          return ranking
            ? { ...player, score: ranking.score, maxStreak: ranking.maxStreak }
            : player;
        }),
        finalResults: event.finalResults,
      }));

    case 'room_deleted':
      return {
        ...withSnapshot(state, (snapshot) => ({
          ...snapshot,
          ...NO_PHASE_DATA,
          phase: 'ROOM_DELETED',
          photoPoolSize: 0,
          you: snapshot.you ? { ...snapshot.you, photos: [] } : null,
          hostControls: false,
        })),
        deletedReason: event.reason,
      };

    case 'error':
      return { ...state, lastError: { code: event.code } };

    // Heartbeat traffic carries no room state.
    case 'pong':
      return state;
  }
}

function gameAt(
  snapshot: RoomSnapshot,
  { roundNumber, roundCount }: { roundNumber: number; roundCount: number },
): RoomSnapshot['game'] {
  return {
    roundNumber,
    roundCount,
    roundCountAdjusted:
      snapshot.game?.roundCountAdjusted ?? roundCount < snapshot.settings.roundCount,
  };
}
