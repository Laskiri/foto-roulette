import { RoomCodeSchema, type RoomCode } from '@foto-roulette/shared';
import { useParams } from 'react-router';
import { useRoomState } from '../../app/session';
import { Button, errorText } from '../../ui';
import { TvFrame } from './TvFrame';
import { TvPhase } from './TvPhase';
import { useTvJoin } from './useTvJoin';
import { useTvShortcuts } from './useTvShortcuts';
import './tv.css';

/** Storskærm at `/tv/:code`: a spectator view of the room, laid out for 16:9. */
export function Tv() {
  const code = (useParams()['code'] ?? '').toUpperCase();
  const parsed = RoomCodeSchema.safeParse(code);
  useTvShortcuts();
  return parsed.success ? (
    <TvRoom roomCode={parsed.data} />
  ) : (
    <TvFrame title="Storskærm">
      <p className="tv-lead">{errorText('room_not_found')}</p>
    </TvFrame>
  );
}

function TvRoom({ roomCode }: { roomCode: RoomCode }) {
  const rejoin = useTvJoin(roomCode);
  const { snapshot, identity, connection, lastError } = useRoomState();

  // Until `useTvJoin` has taken over, the state can still be a player's, even of this room.
  if (snapshot && identity?.role === 'tv' && snapshot.roomCode === roomCode) {
    return <TvPhase snapshot={snapshot} />;
  }
  const failed = connection === 'idle' && lastError;
  return (
    <TvFrame title="Storskærm" roomCode={roomCode}>
      {failed ? (
        <>
          <p className="tv-lead" role="alert">
            {errorText(lastError.code)}
          </p>
          <Button onClick={rejoin}>Prøv igen</Button>
        </>
      ) : (
        <p className="tv-lead">Forbinder…</p>
      )}
    </TvFrame>
  );
}
