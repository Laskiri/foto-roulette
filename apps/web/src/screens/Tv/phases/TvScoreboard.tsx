import type { Player, ScoreboardEntry } from '@foto-roulette/shared';
import type { CSSProperties } from 'react';
import { usePlayerColorStyle } from '../../../theme';
import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { AutoAdvanceNote } from '../AutoAdvanceNote';
import { TvFrame } from '../TvFrame';
import './scoreboard.css';

const SHOWN = 10;

/** TV scoreboard: the top ten as bars, the round's gain in gold at the end of each bar. */
export function TvScoreboard({ snapshot }: ScreenProps) {
  const { scoreboard, players } = snapshot;
  const entries = scoreboard?.entries.slice(0, SHOWN) ?? [];
  const top = Math.max(1, ...entries.map((entry) => entry.score));
  return (
    <TvFrame
      title="Resultattavle"
      roomCode={snapshot.roomCode}
      hostControls={snapshot.hostControls}
    >
      <div className="tv-scoreboard">
        <ol className="tv-board">
          {entries.map((entry, index) => (
            <ScoreRow
              key={entry.playerId}
              entry={entry}
              index={index}
              top={top}
              player={players.find((p) => p.id === entry.playerId)}
            />
          ))}
        </ol>
        <AutoAdvanceNote autoAdvance={scoreboard?.autoAdvance} />
      </div>
    </TvFrame>
  );
}

function ScoreRow({
  entry,
  index,
  top,
  player,
}: {
  entry: ScoreboardEntry;
  index: number;
  top: number;
  player: Player | undefined;
}) {
  const colors = usePlayerColorStyle(player?.colorIndex ?? 0);
  const style = {
    ...(player ? colors : {}),
    '--value': `${(entry.score / top) * 100}%`,
    '--gain': entry.score > 0 ? `${(entry.delta / entry.score) * 100}%` : '0%',
    '--i': index,
  } as CSSProperties;
  return (
    <li className="tv-row" style={style}>
      <span className="tv-row-rank">{entry.rank}.</span>
      <span className="tv-row-name">{player && <PlayerBadge player={player} />}</span>
      <span className="tv-row-track">
        <span className="tv-row-fill">{entry.delta > 0 && <span className="tv-row-gain" />}</span>
      </span>
      <span className="tv-row-score">{entry.score} point</span>
      <span className="tv-row-delta">{entry.delta > 0 && `+${entry.delta}`}</span>
      <span className="tv-row-streak">{entry.streak > 1 && `🔥 ${entry.streak}`}</span>
    </li>
  );
}
