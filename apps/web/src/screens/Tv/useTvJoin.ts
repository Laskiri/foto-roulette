import type { RoomCode } from '@foto-roulette/shared';
import { useCallback, useEffect } from 'react';
import { useSession } from '../../app/session';

/**
 * Joins `roomCode` as a TV for as long as the caller is mounted. If this browser holds the host's
 * token for the room, it is passed on to get host controls. Returns a function that joins again.
 */
export function useTvJoin(roomCode: RoomCode): () => void {
  const session = useSession();
  const join = useCallback(() => {
    session.joinTv(roomCode, session.getPlayerToken(roomCode) ?? undefined);
  }, [session, roomCode]);

  useEffect(() => {
    join();
    // Closes the TV's socket. A TV has no player to leave, so it sends no `leave_room`, which would
    // also invalidate the host's token. The stored token is kept.
    return () => session.leave();
  }, [session, join]);

  return join;
}
