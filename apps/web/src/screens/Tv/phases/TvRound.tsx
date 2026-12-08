import type { ScreenProps } from '../../types';
import { RoundPhoto } from '../RoundPhoto';
import { TvFrame } from '../TvFrame';
import { TvRing } from './TvRing';
import './TvRound.css';

/** TV round, `ROUND_PREPARE` and `ROUND_ACTIVE`: the hero photo, a giant countdown and the guess count. */
export function TvRound({ snapshot }: ScreenProps) {
  const { round, game } = snapshot;
  const preparing = snapshot.phase === 'ROUND_PREPARE';
  return (
    <TvFrame
      title="Hvem har taget billedet?"
      roomCode={snapshot.roomCode}
      hostControls={snapshot.hostControls}
    >
      {/* One tree for both phases, so that the photo stays mounted when the timer starts. */}
      <div className="tv-round">
        <div className="tv-round-stage">
          {round && (
            <RoundPhoto
              key={round.roundToken}
              roomCode={snapshot.roomCode}
              roundToken={round.roundToken}
              preparing={preparing}
            />
          )}
        </div>
        <div className="tv-round-side">
          <p className="tv-lead">
            Runde {game?.roundNumber} / {game?.roundCount}
          </p>
          <TvRing
            startTs={round?.roundStartTs ?? null}
            endTs={round?.roundEndTs ?? null}
            serverTs={snapshot.serverTs}
          />
          <p className="tv-round-count">
            {preparing
              ? 'Gør klar…'
              : `${round?.guessedPlayerIds.length ?? 0} / ${round?.eligibleCount ?? 0} har gættet`}
          </p>
        </div>
      </div>
    </TvFrame>
  );
}
