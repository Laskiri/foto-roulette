import type { ScreenProps } from '../../types';
import { RoundPhoto } from '../RoundPhoto';
import { TvFrame } from '../TvFrame';

/** TV round, `ROUND_PREPARE` and `ROUND_ACTIVE`. Placeholder for #50. */
export function TvRound({ snapshot }: ScreenProps) {
  const { round, game } = snapshot;
  const preparing = snapshot.phase === 'ROUND_PREPARE';
  return (
    <TvFrame
      title="Hvem har taget billedet?"
      roomCode={snapshot.roomCode}
      hostControls={snapshot.hostControls}
    >
      <p className="tv-lead">
        Runde {game?.roundNumber} / {game?.roundCount}
      </p>
      {round && (
        <RoundPhoto
          key={round.roundToken}
          roomCode={snapshot.roomCode}
          roundToken={round.roundToken}
          preparing={preparing}
        />
      )}
      {/* CONTRACT-PENDING(#77): `round_active` will carry `eligibleCount`; until then the
          store estimates it up to the first `guess_progress`. */}
      <p className="tv-lead">
        {preparing
          ? 'Gør klar…'
          : `${round?.guessedPlayerIds.length ?? 0} / ${round?.eligibleCount ?? 0} har gættet`}
      </p>
    </TvFrame>
  );
}
