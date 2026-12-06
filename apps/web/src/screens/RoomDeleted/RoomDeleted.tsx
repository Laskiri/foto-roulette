import type { RoomDeletedEvent } from '@foto-roulette/shared';
import { Button, Screen } from '../../ui';

/** Shown in `ROOM_DELETED`. `reason` is null if only a snapshot told us. */
export function RoomDeleted({
  reason,
  onHome,
}: {
  reason: RoomDeletedEvent['reason'] | null;
  onHome: () => void;
}) {
  return (
    <Screen title="Rummet er slettet">
      {reason === 'idle' && <p>Rummet blev lukket, fordi der ikke skete noget.</p>}
      <p>🔒 Rummet er lukket og alle billeder er slettet</p>
      <Button onClick={onHome}>Til forsiden</Button>
    </Screen>
  );
}
