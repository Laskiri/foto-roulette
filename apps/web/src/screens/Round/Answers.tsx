import type { Player, PlayerId, RoundToken } from '@foto-roulette/shared';
import { errorText } from '../../ui';
import { AnswerGrid } from './AnswerGrid';
import { useGuess } from './useGuess';

export function Answers({
  roundToken,
  players,
  yourGuess,
  timeUp,
}: {
  roundToken: RoundToken;
  players: Player[];
  yourGuess: PlayerId | null;
  timeUp: boolean;
}) {
  const { lockedId, sendingId, rejection, online, guess } = useGuess(roundToken, yourGuess);

  let message = 'Tryk hurtigt på billedets ejer!';
  if (lockedId !== null) message = 'Gæt låst! 🤞';
  else if (timeUp) message = 'Tiden løb ud! ⏱️';
  else if (sendingId !== null) message = 'Sender dit gæt…';
  else if (rejection) message = errorText(rejection.code);

  return (
    <section className="round-answer-area">
      <p className="round-message" role="status">
        {message}
      </p>
      <AnswerGrid
        players={players}
        chosenId={lockedId ?? sendingId}
        disabled={lockedId !== null || sendingId !== null || timeUp || !online}
        onChoose={guess}
      />
    </section>
  );
}

/** Shown instead of the grid to the owner of the photo, who cannot guess. */
export function OwnPhotoNotice() {
  return (
    <section className="round-own-photo">
      <p className="round-own-photo-title">Det er dit billede! 🤫</p>
      <p>Hold masken, mens de andre gætter.</p>
    </section>
  );
}
