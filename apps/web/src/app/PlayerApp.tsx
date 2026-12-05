import { RoomCodeSchema, type RoomCode } from '@foto-roulette/shared';
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router';
import { MainMenu } from '../screens/MainMenu/MainMenu';
import { Screen } from '../ui';
import { PhaseScreen } from './PhaseScreen';
import { useRoomState, useSession } from './session';

/** The route `/r/:code`: rejoins the room if possible, then renders its phase. */
export function PlayerApp() {
  const parsed = RoomCodeSchema.safeParse(useParams()['code']?.toUpperCase());
  return parsed.success ? <Room roomCode={parsed.data} /> : <Navigate to="/" replace />;
}

function Room({ roomCode }: { roomCode: RoomCode }) {
  const session = useSession();
  const { snapshot, identity, connection } = useRoomState();

  useEffect(() => {
    session.resume(roomCode);
  }, [session, roomCode]);

  if (snapshot?.roomCode === roomCode && identity?.role === 'player') {
    return <PhaseScreen snapshot={snapshot} />;
  }
  if (connection === 'reconnecting') {
    return <Screen title="Et øjeblik…" />;
  }
  // Not a member (yet): the main menu offers to join this room. It stays mounted while a join is
  // in flight, so a rejected name does not wipe the form.
  return <MainMenu initialRoomCode={roomCode} />;
}
