import { Screen } from '../../ui';
import type { ScreenProps } from '../types';

/**
 * Spilleskærm. Placeholder for #41. Covers `ROUND_PREPARE` and `ROUND_ACTIVE`, so the preloaded
 * photo stays mounted when the timer starts.
 */
export function Round({ snapshot }: ScreenProps) {
  return (
    <Screen title="Hvem har taget billedet?">
      <p>
        Runde {snapshot.game?.roundNumber} / {snapshot.game?.roundCount}
      </p>
      <p>{snapshot.phase === 'ROUND_PREPARE' ? 'Gør klar…' : 'Gæt nu!'}</p>
    </Screen>
  );
}
