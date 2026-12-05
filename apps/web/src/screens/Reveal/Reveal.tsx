import { PlayerBadge, Screen } from '../../ui';
import type { ScreenProps } from '../types';

/** Afsløringsskærm. Placeholder for #42. */
export function Reveal({ snapshot }: ScreenProps) {
  const owner = snapshot.players.find((p) => p.id === snapshot.reveal?.ownerPlayerId);
  return (
    <Screen title="Afsløring">
      {owner && (
        <p>
          Billedet tilhører <PlayerBadge player={owner} />
        </p>
      )}
    </Screen>
  );
}
