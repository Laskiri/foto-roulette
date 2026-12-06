import { Navigate } from 'react-router';
import { MainMenu } from '../screens/MainMenu/MainMenu';
import { useRoomState } from './session';

/** The route `/`: the main menu, which hands over to the room as soon as one is joined. */
export function Home() {
  const { snapshot, identity } = useRoomState();
  if (snapshot && identity?.role === 'player' && snapshot.phase !== 'ROOM_DELETED') {
    return <Navigate to={`/r/${snapshot.roomCode}`} replace />;
  }
  return <MainMenu />;
}
