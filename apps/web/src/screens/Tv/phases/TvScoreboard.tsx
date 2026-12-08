import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { AutoAdvanceNote } from '../AutoAdvanceNote';
import { TvFrame } from '../TvFrame';

const SHOWN = 10;

/** TV scoreboard. Placeholder for #52, which adds the animated bars. */
export function TvScoreboard({ snapshot }: ScreenProps) {
  const { scoreboard, players } = snapshot;
  return (
    <TvFrame
      title="Resultattavle"
      roomCode={snapshot.roomCode}
      hostControls={snapshot.hostControls}
    >
      <ol className="tv-ranking">
        {scoreboard?.entries.slice(0, SHOWN).map((entry) => {
          const player = players.find((p) => p.id === entry.playerId);
          return (
            <li key={entry.playerId} className="tv-tile">
              <span>{entry.rank}.</span>
              {player && <PlayerBadge player={player} />}
              <span className="tv-score">{entry.score} point</span>
              <span className="tv-delta">+{entry.delta}</span>
              {entry.streak > 1 && <span>🔥 {entry.streak}</span>}
            </li>
          );
        })}
      </ol>
      <AutoAdvanceNote autoAdvance={scoreboard?.autoAdvance} />
    </TvFrame>
  );
}
