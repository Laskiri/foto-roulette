import type { CurrentRound, GameProgress, RoomSnapshot } from '@foto-roulette/shared';
import { useEffect, useRef } from 'react';
import { useRoomState, useSession } from '../../app/session';
import type { ScreenProps } from '../types';
import { Answers, OwnPhotoNotice } from './Answers';
import { Hud } from './Hud';
import { PhotoError } from './PhotoError';
import { PrepareOverlay } from './PrepareOverlay';
import './Round.css';
import { useCountdown } from './useCountdown';
import { useRoundPhoto, type PhotoStatus } from './useRoundPhoto';

interface RoundProps extends ScreenProps {
  /**
   * True when the player owns the round's photo.
   * CONTRACT-GAP: nothing in the contract tells a client this (`CurrentRound` has no owner or
   * per-recipient flag), so the app cannot set it yet.
   */
  isOwnPhoto?: boolean;
}

/**
 * Spilleskærm. Covers `ROUND_PREPARE` and `ROUND_ACTIVE`, so the preloaded photo stays mounted when
 * the timer starts.
 */
export function Round({ snapshot, isOwnPhoto = false }: RoundProps) {
  const { game, round } = snapshot;
  if (!game || !round) return null;
  // Keyed, so that nothing about one round's photo or guess carries over to the next.
  return (
    <RoundView
      key={round.roundToken}
      snapshot={snapshot}
      game={game}
      round={round}
      isOwnPhoto={isOwnPhoto}
    />
  );
}

function RoundView({
  snapshot,
  game,
  round,
  isOwnPhoto,
}: {
  snapshot: RoomSnapshot;
  game: GameProgress;
  round: CurrentRound;
  isOwnPhoto: boolean;
}) {
  const { serverOffsetMs } = useRoomState();
  const preparing = snapshot.phase === 'ROUND_PREPARE';
  const { ref: photoRef, attempt, status, retry } = useRoundPhoto();
  usePhotoReady(round.roundToken, preparing && status === 'ready');
  const countdown = useCountdown(round.roundStartTs, round.roundEndTs, serverOffsetMs);

  return (
    <main className="screen round">
      <h1 className="round-visually-hidden">Hvem har taget billedet?</h1>
      <div className="round-content" inert={preparing}>
        <Hud
          roundNumber={game.roundNumber}
          roundCount={game.roundCount}
          countdown={countdown}
          answerSeconds={snapshot.settings.answerSeconds}
          guessedCount={round.guessedPlayerIds.length}
          // CONTRACT-PENDING(#77): until `round_active` carries `eligibleCount`, the store only
          // estimates it before the first `guess_progress`.
          eligibleCount={round.eligibleCount}
        />
        <figure className="round-frame">
          <img
            key={attempt}
            ref={photoRef}
            className="round-photo"
            src={`/api/rooms/${snapshot.roomCode}/photo/${round.roundToken}`}
            alt="Rundens billede"
            data-status={status}
          />
          <PhotoPlaceholder status={preparing ? 'ready' : status} onRetry={retry} />
        </figure>
        {isOwnPhoto ? (
          <OwnPhotoNotice />
        ) : (
          <Answers
            roundToken={round.roundToken}
            players={snapshot.players}
            yourGuess={round.yourGuess}
            timeUp={countdown?.remainingMs === 0}
          />
        )}
      </div>
      {preparing && (
        <PrepareOverlay
          roundNumber={game.roundNumber}
          roundCount={game.roundCount}
          status={status}
          onRetry={retry}
        />
      )}
    </main>
  );
}

/** Fills the frame while a photo is still missing after the timer started, e.g. on a reconnect. */
function PhotoPlaceholder({ status, onRetry }: { status: PhotoStatus; onRetry: () => void }) {
  if (status === 'ready') return null;
  if (status === 'failed') return <PhotoError onRetry={onRetry} />;
  return <p className="round-photo-loading">Henter billedet…</p>;
}

/** Sends `photo_ready` once, and again after a reconnect while the round is still preparing. */
function usePhotoReady(roundToken: string, decoded: boolean): void {
  const session = useSession();
  const online = useRoomState().connection === 'online';
  const sent = useRef(false);

  useEffect(() => {
    if (!online) sent.current = false;
    else if (decoded && !sent.current) {
      sent.current = session.send({ type: 'photo_ready', roundToken });
    }
  }, [session, online, decoded, roundToken]);
}
