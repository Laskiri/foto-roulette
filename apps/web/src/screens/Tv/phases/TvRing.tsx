import { useEffect, useRef, useState } from 'react';
import { secondsLeft, timerFraction } from './countdown';
import './TvRound.css';

/** Below this many seconds the ring turns to the warning colour. */
const WARNING_SECONDS = 5;
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A giant countdown ring. Times are server timestamps: the offset between the server's clock and
 * this screen's is taken from each snapshot's `serverTs`, so a TV with a wrong clock still counts
 * down correctly. Without `startTs` (ROUND_PREPARE) the ring is full and shows no number.
 */
export function TvRing({
  startTs,
  endTs,
  serverTs,
}: {
  startTs: number | null;
  endTs: number | null;
  serverTs: number;
}) {
  const offset = useRef(0);
  const [now, setNow] = useState(serverTs);
  const timed = startTs !== null && endTs !== null;

  // Recorded on every snapshot, so that a reconnect corrects the offset.
  useEffect(() => {
    offset.current = serverTs - Date.now();
  }, [serverTs]);

  useEffect(() => {
    if (!timed) return;
    let frame = 0;
    const tick = () => {
      setNow(Date.now() + offset.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [timed, startTs, endTs]);

  const fraction = startTs !== null && endTs !== null ? timerFraction(startTs, endTs, now) : 1;
  const seconds = endTs !== null && timed ? secondsLeft(endTs, now) : null;
  const warning = seconds !== null && seconds <= WARNING_SECONDS;

  return (
    <div
      className={warning ? 'tv-ring tv-ring-warning' : 'tv-ring'}
      role="timer"
      aria-label={seconds === null ? 'Nedtælling' : `${seconds} sekunder tilbage`}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="tv-ring-track" cx="50" cy="50" r={RADIUS} />
        <circle
          className="tv-ring-bar"
          cx="50"
          cy="50"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
        />
      </svg>
      {seconds !== null && <span className="tv-ring-number">{seconds}</span>}
    </div>
  );
}
