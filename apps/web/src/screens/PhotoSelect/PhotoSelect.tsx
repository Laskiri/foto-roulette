import { Button, Screen } from '../../ui';
import type { ScreenProps } from '../types';

/**
 * Billedudvælgelse. Placeholder for #39. Not a room phase: each player opens it on their own phone
 * while the room stays in `LOBBY`.
 */
export function PhotoSelect({ snapshot, onDone }: ScreenProps & { onDone: () => void }) {
  return (
    <Screen title="Vælg billeder">
      <p>Du har uploadet {snapshot.you?.photos.length ?? 0} billeder.</p>
      <Button variant="secondary" onClick={onDone}>
        Tilbage til lobbyen
      </Button>
    </Screen>
  );
}
