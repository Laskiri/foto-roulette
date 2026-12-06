import type { CSSProperties } from 'react';
import type { Countdown } from './useCountdown';

type Urgency = 'calm' | 'warning' | 'urgent';

function urgencyOf(fraction: number): Urgency {
  if (fraction > 0.6) return 'calm';
  return fraction > 0.3 ? 'warning' : 'urgent';
}

export function Hud({
  roundNumber,
  roundCount,
  countdown,
  answerSeconds,
  guessedCount,
  eligibleCount,
}: {
  roundNumber: number;
  roundCount: number;
  countdown: Countdown | null;
  /** Shown until the timer starts. */
  answerSeconds: number;
  guessedCount: number;
  eligibleCount: number;
}) {
  const fraction = countdown?.fraction ?? 1;
  const seconds = countdown ? Math.ceil(countdown.remainingMs / 1000) : answerSeconds;
  return (
    <header
      className="round-hud"
      data-urgency={urgencyOf(fraction)}
      style={{ '--time-left': fraction } as CSSProperties}
    >
      <p className="round-pill">
        Runde {roundNumber} / {roundCount}
      </p>
      <p className="round-clock" role="timer" aria-label={`${seconds} sekunder tilbage`}>
        <span>{seconds}s</span>
      </p>
      <p className="round-pill round-pill-progress">
        {guessedCount} / {eligibleCount} har gættet
      </p>
      <div className="round-timebar" aria-hidden="true">
        <div className="round-timebar-fill" />
      </div>
    </header>
  );
}
