import { Button, Card, PlayerBadge, Screen } from '../../ui';
import type { ScreenProps } from '../types';

/** Lobby. Placeholder for #37. */
export function Lobby({ snapshot, onPickPhotos }: ScreenProps & { onPickPhotos: () => void }) {
  return (
    <Screen title="Lobby">
      <p className="room-code">{snapshot.roomCode}</p>
      <Card>
        <ul className="player-list">
          {snapshot.players.map((player) => (
            <li key={player.id}>
              <PlayerBadge player={player} />
            </li>
          ))}
        </ul>
      </Card>
      <Button onClick={onPickPhotos}>Vælg dine billeder →</Button>
    </Screen>
  );
}
