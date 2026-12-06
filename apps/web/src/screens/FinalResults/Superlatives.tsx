import { SUPERLATIVE_LABELS, type Player, type Superlative } from '@foto-roulette/shared';
import { PlayerBadge } from '../../ui';
import { formatSuperlativeValue } from './format';

/** One card per award that was given. An award nobody qualified for is left out. */
export function Superlatives({
  superlatives,
  players,
}: {
  superlatives: readonly Superlative[];
  players: readonly Player[];
}) {
  const given = superlatives.flatMap((s) => {
    const player = players.find((p) => p.id === s.playerId);
    return player && s.value !== null ? [{ ...s, player, value: s.value }] : [];
  });
  if (given.length === 0) return null;
  return (
    <section aria-label="Priser">
      <ul className="superlatives">
        {given.map((s) => (
          <li key={s.id} className="card superlative">
            <strong className="superlative-label">{SUPERLATIVE_LABELS[s.id]}</strong>
            <PlayerBadge player={s.player} />
            <span className="superlative-value">{formatSuperlativeValue(s.id, s.value)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
