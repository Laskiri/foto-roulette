import {
  SUPERLATIVE_LABELS,
  getPlayerColor,
  type FinalRanking,
  type Player,
  type ReplayItem,
  type RoomCode,
  type Superlative,
  type SuperlativeId,
} from '@foto-roulette/shared';
import { useEffect, useState } from 'react';
import { usePlayerColorStyle, useTheme } from '../../../theme';
import { PlayerBadge } from '../../../ui';
import { roundPhotoUrl } from '../../../ui/roundPhoto';
import type { ScreenProps } from '../../types';
import { possessive } from '../possessive';
import { TvFrame } from '../TvFrame';
import { TvConfetti } from './TvConfetti';
import { formatSuperlativeValue } from './superlativeValue';
import { useReducedMotion } from './useReducedMotion';
import './TvFinal.css';

const PODIUM = 3;
const REPLAY_INTERVAL_MS = 6000;
const MEDALS = ['🥇', '🥈', '🥉'];

interface Award {
  id: SuperlativeId;
  player: Player;
  value: number;
}

/** The awards that were given. An award nobody earned has no player and is left out. */
function awardsOf(superlatives: readonly Superlative[], players: readonly Player[]): Award[] {
  return superlatives.flatMap((superlative) => {
    const player = players.find((p) => p.id === superlative.playerId);
    return player && superlative.value !== null
      ? [{ id: superlative.id, player, value: superlative.value }]
      : [];
  });
}

/** TV finale: confetti, the top three on a podium, the awards and the cycling replay photos. */
export function TvFinal({ snapshot }: ScreenProps) {
  const { finalResults, players, roomCode, hostControls } = snapshot;
  const theme = useTheme();
  const reduced = useReducedMotion();
  const podium = finalResults?.rankings.slice(0, PODIUM) ?? [];
  const awards = awardsOf(finalResults?.superlatives ?? [], players);
  const confetti = [...new Set(players.map((p) => getPlayerColor(p.colorIndex, theme.id).fill))];

  return (
    <TvFrame title="Slutresultat" roomCode={roomCode} hostControls={hostControls}>
      <div className="tv-final">
        <ol className="tv-final-podium" aria-label="Top tre">
          {podium.map((ranking) => {
            const player = players.find((p) => p.id === ranking.playerId);
            return player ? (
              <PodiumStep key={ranking.playerId} ranking={ranking} player={player} />
            ) : null;
          })}
        </ol>
        {awards.length > 0 && (
          <ul className="tv-final-awards">
            {awards.map((award) => (
              <li key={award.id} className="tv-final-award">
                <span className="tv-final-award-label">{SUPERLATIVE_LABELS[award.id]}</span>
                <PlayerBadge player={award.player} />
                <span className="tv-lead">{formatSuperlativeValue(award.id, award.value)}</span>
              </li>
            ))}
          </ul>
        )}
        <Replay
          roomCode={roomCode}
          items={finalResults?.replay ?? []}
          players={players}
          hostControls={hostControls}
        />
      </div>
      {!reduced && (
        <TvConfetti colors={confetti.length > 0 ? confetti : [theme.colors.highlight]} />
      )}
    </TvFrame>
  );
}

function PodiumStep({ ranking, player }: { ranking: FinalRanking; player: Player }) {
  const style = usePlayerColorStyle(player.colorIndex);
  return (
    <li className="tv-final-step" data-rank={ranking.rank} style={style}>
      <span className="tv-final-medal" aria-hidden="true">
        {MEDALS[ranking.rank - 1]}
      </span>
      <span className="tv-final-place">{ranking.rank}. plads</span>
      <span className="tv-final-name">
        <span aria-hidden="true">{player.emoji}</span> {player.name}
      </span>
      <span className="tv-score">{ranking.score} point</span>
    </li>
  );
}

/**
 * The replay photos, one at a time. Advances every few seconds; with host controls, ← and → browse
 * and restart the wait.
 */
function Replay({
  roomCode,
  items,
  players,
  hostControls,
}: {
  roomCode: RoomCode;
  items: readonly ReplayItem[];
  players: readonly Player[];
  hostControls: boolean;
}) {
  const [index, setIndex] = useState(0);
  const count = items.length;
  const current = count > 0 ? index % count : 0;

  useEffect(() => {
    if (count < 2) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), REPLAY_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [current, count]);

  useEffect(() => {
    if (!hostControls || count < 2) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      setIndex((i) => (((i + step) % count) + count) % count);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hostControls, count]);

  const item = items[current];
  if (!item) return null;
  const owner = players.find((p) => p.id === item.ownerPlayerId);
  return (
    <figure className="tv-final-replay">
      <img
        key={item.roundToken}
        src={roundPhotoUrl(roomCode, item.roundToken)}
        alt={`Billede fra runde ${item.roundNumber}`}
      />
      <figcaption className="tv-lead">
        Runde {item.roundNumber}
        {owner && <> · {possessive(owner.name)} billede</>}
        {item.isPlanted && ' 🌱 plantet'} · {current + 1} / {count}
      </figcaption>
    </figure>
  );
}
