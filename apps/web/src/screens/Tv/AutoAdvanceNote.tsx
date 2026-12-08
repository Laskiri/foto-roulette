import type { AutoAdvance } from '@foto-roulette/shared';

export function AutoAdvanceNote({ autoAdvance }: { autoAdvance: AutoAdvance | undefined }) {
  return (
    <p role="status" className="tv-lead">
      {autoAdvance?.paused && '⏸ Sat på pause'}
    </p>
  );
}
