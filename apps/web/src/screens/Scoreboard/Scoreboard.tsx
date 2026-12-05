import { PlayerBadge, Screen } from '../../ui';
import type { ScreenProps } from '../types';

/** Resultattavle. Placeholder for #43. */
export function Scoreboard({ snapshot }: ScreenProps) {
  return (
    <Screen title="Resultattavle">
      <ol className="player-list">
        {snapshot.scoreboard?.entries.map((entry) => {
          const player = snapshot.players.find((p) => p.id === entry.playerId);
          return (
            <li key={entry.playerId}>
              {player && <PlayerBadge player={player} />} {entry.score} point
            </li>
          );
        })}
      </ol>
    </Screen>
  );
}
