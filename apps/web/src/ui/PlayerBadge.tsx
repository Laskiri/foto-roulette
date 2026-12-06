import type { Player } from '@foto-roulette/shared';
import { usePlayerColorStyle } from '../theme';

/** A player's emoji and name in their colour. */
export function PlayerBadge({ player }: { player: Player }) {
  return (
    <span className="player-badge" style={usePlayerColorStyle(player.colorIndex)}>
      <span aria-hidden="true">{player.emoji}</span> {player.name}
    </span>
  );
}
