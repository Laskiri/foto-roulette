import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { TvFrame } from '../TvFrame';

const PODIUM = 3;

/** TV finale. Placeholder for #53, which adds the podium, superlatives and Genvisning. */
export function TvFinal({ snapshot }: ScreenProps) {
  const { finalResults, players } = snapshot;
  return (
    <TvFrame title="Slutresultat" roomCode={snapshot.roomCode} hostControls={snapshot.hostControls}>
      <ol className="tv-podium">
        {finalResults?.rankings.slice(0, PODIUM).map((ranking) => {
          const player = players.find((p) => p.id === ranking.playerId);
          return (
            <li key={ranking.playerId} className="tv-tile">
              <span>{ranking.rank}.</span>
              {player && <PlayerBadge player={player} />}
              <span className="tv-score">{ranking.score} point</span>
            </li>
          );
        })}
      </ol>
    </TvFrame>
  );
}
