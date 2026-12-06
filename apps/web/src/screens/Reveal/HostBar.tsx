import { Button } from '../../ui';

/** The host's controls for the reveal. Shown to the host, or to a TV that has host controls. */
export function HostBar({
  paused,
  secondsLeft,
  onTogglePause,
  onNext,
}: {
  paused: boolean;
  /** `null` while paused or when the room state has no timer. */
  secondsLeft: number | null;
  onTogglePause: () => void;
  onNext: () => void;
}) {
  return (
    <section className="host-bar" aria-label="Værtstyring">
      <p className="host-bar-label">Værtstyring</p>
      {!paused && secondsLeft !== null && (
        <p className="host-bar-countdown" role="status">
          {`Auto-videre om ${secondsLeft} sek`}
        </p>
      )}
      <div className="host-bar-actions">
        <Button variant="secondary" onClick={onTogglePause}>
          {paused ? 'Fortsæt' : '⏸ Pause'}
        </Button>
        <Button variant="primary" onClick={onNext}>
          Næste →
        </Button>
      </div>
    </section>
  );
}
