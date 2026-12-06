import { Button } from '../../ui';

export function PhotoError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="round-photo-error" role="alert">
      <p>Billedet kunne ikke hentes 😕</p>
      <Button variant="highlight" onClick={onRetry}>
        Prøv igen
      </Button>
    </div>
  );
}
