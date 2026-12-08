import type { Player, PlayerRoundResult } from '@foto-roulette/shared';
import { usePlayerColorStyle } from '../../theme';
import { correctPercent, voteTally } from './reveal';

/** Who guessed whom: one chip per guessed player, in that player's colour. */
export function VoteChips({
  players,
  results,
}: {
  players: readonly Player[];
  results: readonly PlayerRoundResult[];
}) {
  const tallies = voteTally(players, results);
  const percent = correctPercent(results);
  return (
    <section className="vote-chips-section">
      <h3 className="vote-chips-heading">Hvem gættede på hvem?</h3>
      {tallies.length === 0 ? (
        <p className="result-card-detail">Ingen nåede at gætte</p>
      ) : (
        <ul className="vote-chips" aria-label="Hvem gættede på hvem">
          {tallies.map((tally) => (
            <VoteChip
              key={tally.target.id}
              target={tally.target}
              count={tally.guessers.length}
              guessers={tally.guessers}
            />
          ))}
        </ul>
      )}
      {percent !== null && <p className="result-card-detail">{`${percent}% gættede rigtigt`}</p>}
    </section>
  );
}

function VoteChip({
  target,
  count,
  guessers,
}: {
  target: Player;
  count: number;
  guessers: Player[];
}) {
  return (
    <li className="vote-chip">
      <span className="player-badge" style={usePlayerColorStyle(target.colorIndex)}>
        {`${target.emoji} ${target.name} (${count})`}
      </span>
      <span className="vote-chip-guessers">{guessers.map((g) => g.name).join(', ')}</span>
    </li>
  );
}
