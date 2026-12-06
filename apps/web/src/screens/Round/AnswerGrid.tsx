import type { Player, PlayerId } from '@foto-roulette/shared';
import { usePlayerColorStyle } from '../../theme';

/** Above this many players the grid switches to three compact columns. */
export const COMPACT_ABOVE = 8;

/**
 * One button per player, the guesser included: leaving a name out would give away whose photo it
 * is not.
 */
export function AnswerGrid({
  players,
  chosenId,
  disabled,
  onChoose,
}: {
  players: Player[];
  chosenId: PlayerId | null;
  disabled: boolean;
  onChoose: (playerId: PlayerId) => void;
}) {
  const compact = players.length > COMPACT_ABOVE;
  return (
    <ul className={compact ? 'round-answers round-answers-compact' : 'round-answers'}>
      {players.map((player) => (
        <li key={player.id}>
          <AnswerButton
            player={player}
            chosen={player.id === chosenId}
            disabled={disabled}
            onClick={() => onChoose(player.id)}
          />
        </li>
      ))}
    </ul>
  );
}

function AnswerButton({
  player,
  chosen,
  disabled,
  onClick,
}: {
  player: Player;
  chosen: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="round-answer"
      style={usePlayerColorStyle(player.colorIndex)}
      aria-pressed={chosen}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="round-answer-emoji" aria-hidden="true">
        {player.emoji}
      </span>
      <span className="round-answer-name">{player.name}</span>
    </button>
  );
}
