// Runs the real app against a scripted socket: `?mock=<RoomPhase>`, optionally with
// `&as=guest|tv|host-tv` (default: host). On `/tv/…` the default viewer is a plain TV.
import { RoomPhaseSchema, type RoomPhase } from '@foto-roulette/shared';
import { createRoomSession, type Credentials, type RoomSession } from '../net';
import { overrideRoundPhotoUrl } from '../ui/roundPhoto';
import { MOCK_PLAYER_TOKEN, MOCK_ROOM_CODE, mockSnapshot, type MockViewer } from './fixtures';
import { createMockNetwork } from './mockSocket';
import { MOCK_PHOTO_URL } from './photo';

/** A session that is already joining a mock room in `phase`. Nothing is persisted. */
export function createMockSession(phase: RoomPhase, viewer: MockViewer = 'host'): RoomSession {
  const network = createMockNetwork((socket) => {
    socket.onSend = (event) => {
      if (
        event.type !== 'reconnect' &&
        event.type !== 'join_room' &&
        event.type !== 'create_room'
      ) {
        return;
      }
      const snapshot = mockSnapshot(phase, { viewer });
      queueMicrotask(() =>
        socket.receive(
          snapshot.you
            ? {
                type: 'room_joined',
                role: 'player',
                playerId: snapshot.you.playerId,
                playerToken: MOCK_PLAYER_TOKEN,
                snapshot,
              }
            : { type: 'room_joined', role: 'tv', hostControls: snapshot.hostControls, snapshot },
        ),
      );
    };
    queueMicrotask(() => socket.open());
  });

  let stored: Credentials | null = { roomCode: MOCK_ROOM_CODE, playerToken: MOCK_PLAYER_TOKEN };
  const session = createRoomSession({
    transport: network.transport,
    credentials: {
      load: () => stored,
      save: (credentials) => (stored = credentials),
      clear: () => (stored = null),
    },
  });

  if (viewer === 'tv' || viewer === 'host-tv') {
    session.joinTv(MOCK_ROOM_CODE, viewer === 'host-tv' ? MOCK_PLAYER_TOKEN : undefined);
  } else {
    session.resume(MOCK_ROOM_CODE);
  }
  return session;
}

const VIEWERS: readonly MockViewer[] = ['host', 'guest', 'tv', 'host-tv'];

/** Returns null unless the URL asks for a mock. Moves `/` to the mock room's route. */
export function startMockFromUrl(
  location: Pick<Location, 'pathname' | 'search'>,
  history: Pick<History, 'replaceState'>,
): RoomSession | null {
  const query = new URLSearchParams(location.search);
  const requested = query.get('mock');
  if (requested === null) return null;
  const phase = RoomPhaseSchema.safeParse(requested.toUpperCase());
  if (!phase.success) {
    console.warn(`Unknown mock phase. Use one of: ${RoomPhaseSchema.options.join(', ')}`);
    return null;
  }

  const onTv = location.pathname.startsWith('/tv/');
  const viewer = VIEWERS.find((v) => v === query.get('as')) ?? (onTv ? 'tv' : 'host');
  const isTv = viewer === 'tv' || viewer === 'host-tv';
  const path = `/${isTv ? 'tv' : 'r'}/${MOCK_ROOM_CODE}`;
  if (location.pathname !== path) history.replaceState(null, '', `${path}${location.search}`);
  overrideRoundPhotoUrl(() => MOCK_PHOTO_URL);
  return createMockSession(phase.data, viewer);
}
