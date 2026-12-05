import { PlayerBadge, Screen } from '../../ui';
import type { ScreenProps } from '../types';

/** Afslutningsskærm. Placeholder for #45. */
export function FinalResults({ snapshot }: ScreenProps) {
  return (
    <Screen title="Slutresultat">
      <ol className="player-list">
        {snapshot.finalResults?.rankings.map((ranking) => {
          const player = snapshot.players.find((p) => p.id === ranking.playerId);
          return (
            <li key={ranking.playerId}>
              {player && <PlayerBadge player={player} />} {ranking.score} point
            </li>
          );
        })}
      </ol>
    </Screen>
  );
}
