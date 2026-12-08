import type { FinalRanking, Player } from '@foto-roulette/shared';
import { PlayerBadge } from '../../ui';

const MEDAL: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** Visual order: second, first, third. */
const ORDER = [1, 0, 2];

export function Podium({
  rankings,
  players,
}: {
  rankings: readonly FinalRanking[];
  players: readonly Player[];
}) {
  const top = rankings.slice(0, 3);
  const rest = rankings.slice(3);
  const find = (id: string) => players.find((p) => p.id === id);
  return (
    <section aria-label="Podie">
      <ol className="podium">
        {ORDER.map((index) => {
          const ranking = top[index];
          if (!ranking) return null;
          const player = find(ranking.playerId);
          return (
            <li key={ranking.playerId} className={`podium-place podium-place-${ranking.rank}`}>
              <span className="podium-medal" aria-hidden="true">
                {MEDAL[ranking.rank] ?? ''}
              </span>
              {player && <PlayerBadge player={player} />}
              <span className="podium-score">{ranking.score} point</span>
              <span className="podium-step">{ranking.rank}.</span>
            </li>
          );
        })}
      </ol>
      {rest.length > 0 && (
        <ol className="player-list final-rest" start={4}>
          {rest.map((ranking) => {
            const player = find(ranking.playerId);
            return (
              <li key={ranking.playerId}>
                {ranking.rank}. {player && <PlayerBadge player={player} />} {ranking.score} point
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
