import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { TvFrame } from '../TvFrame';

/** TV lobby. Placeholder for #50, which adds the QR code and animated tiles. */
export function TvLobby({ snapshot }: ScreenProps) {
  return (
    <TvFrame title="Lobby" hostControls={snapshot.hostControls}>
      <p className="tv-lead">Deltag på {window.location.host} med rumkoden</p>
      <p className="tv-join-code">{snapshot.roomCode}</p>
      <ul className="tv-grid">
        {snapshot.players.map((player) => (
          <li key={player.id} className="tv-tile">
            <PlayerBadge player={player} />
            <span>{player.photosReady ? 'Klar ✅' : 'Vælger billeder…'}</span>
          </li>
        ))}
      </ul>
    </TvFrame>
  );
}
