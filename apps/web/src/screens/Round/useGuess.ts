import type { PlayerId, RoundToken } from '@foto-roulette/shared';
import { useState } from 'react';
import { useRoomState, useSession } from '../../app/session';
import type { RoomState } from '../../store';

interface SentGuess {
  playerId: PlayerId;
  /** The error that was showing when it was sent; a newer one is taken to be its answer. */
  errorBefore: RoomState['lastError'];
}

/**
 * The player's one guess in a round. `lockedId` is what the server has accepted, including a guess
 * restored by a reconnect snapshot. `sendingId` is a guess still waiting for that answer. It is
 * given up if the connection drops or the server answers with an error, so the player can retry.
 */
export function useGuess(roundToken: RoundToken, lockedId: PlayerId | null) {
  const session = useSession();
  const { connection, lastError } = useRoomState();
  const [sent, setSent] = useState<SentGuess | null>(null);
  const [rejection, setRejection] = useState<RoomState['lastError']>(null);

  const online = connection === 'online';
  const rejected = sent !== null && lastError !== null && lastError !== sent.errorBefore;
  if (sent && (!online || rejected)) {
    setSent(null);
    if (rejected) setRejection(lastError);
  }

  function guess(playerId: PlayerId): void {
    if (lockedId !== null || sent !== null) return;
    if (session.send({ type: 'guess', roundToken, guessedPlayerId: playerId })) {
      setSent({ playerId, errorBefore: lastError });
      setRejection(null);
    }
  }

  return {
    lockedId,
    sendingId: lockedId === null ? (sent?.playerId ?? null) : null,
    rejection: lockedId === null && sent === null ? rejection : null,
    online,
    guess,
  };
}
