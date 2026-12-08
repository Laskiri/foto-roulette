import { PhotoError } from './PhotoError';
import type { PhotoStatus } from './useRoundPhoto';

/** Covers the screen during ROUND_PREPARE, so that nobody sees the photo before the others. */
export function PrepareOverlay({
  roundNumber,
  roundCount,
  status,
  onRetry,
}: {
  roundNumber: number;
  roundCount: number;
  status: PhotoStatus;
  onRetry: () => void;
}) {
  return (
    <div className="round-overlay">
      <p className="round-pill">
        Runde {roundNumber} / {roundCount}
      </p>
      <h2>Gør jer klar…</h2>
      {status === 'failed' ? (
        <PhotoError onRetry={onRetry} />
      ) : (
        <div className="round-spinner" aria-hidden="true">
          📸
        </div>
      )}
    </div>
  );
}
