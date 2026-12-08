import type { RoomCode, RoundToken } from '@foto-roulette/shared';
import { useEffect, useRef, useState } from 'react';
import { useRoomState, useSession } from '../../app/session';
import { roundPhotoUrl } from '../../ui/roundPhoto';

export const PHOTO_RETRY_BASE_MS = 500;
const PHOTO_RETRY_MAX_MS = 5000;

/**
 * The round's photo, hidden while `preparing`. Once decoded, a preparing round is acknowledged with
 * `photo_ready`, again after a reconnect. Mount it with the round token as key.
 */
export function RoundPhoto({
  roomCode,
  roundToken,
  preparing,
}: {
  roomCode: RoomCode;
  roundToken: RoundToken;
  preparing: boolean;
}) {
  const session = useSession();
  const { connection } = useRoomState();
  const image = useRef<HTMLImageElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [decoded, setDecoded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    image.current?.decode().then(
      () => {
        if (!current) return;
        setDecoded(true);
        setFailed(false);
      },
      () => {
        if (!current) return;
        setFailed(true);
        const delay = Math.min(PHOTO_RETRY_BASE_MS * 2 ** attempt, PHOTO_RETRY_MAX_MS);
        retry = setTimeout(() => setAttempt(attempt + 1), delay);
      },
    );
    return () => {
      current = false;
      clearTimeout(retry);
    };
  }, [attempt]);

  useEffect(() => {
    if (decoded && preparing && connection === 'online') {
      session.send({ type: 'photo_ready', roundToken });
    }
  }, [session, decoded, preparing, connection, roundToken]);

  return (
    <div className="tv-photo">
      {/* A new element per attempt makes the browser fetch again. */}
      <img
        key={attempt}
        ref={image}
        src={roundPhotoUrl(roomCode, roundToken)}
        alt="Rundens billede"
        hidden={preparing || !decoded}
      />
      {failed && <p className="tv-lead">Billedet kunne ikke hentes. Prøver igen…</p>}
    </div>
  );
}
