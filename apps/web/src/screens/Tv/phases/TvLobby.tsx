import type { Player } from '@foto-roulette/shared';
import { QRCodeSVG } from 'qrcode.react';
import { usePlayerColorStyle } from '../../../theme';
import type { ScreenProps } from '../../types';
import { TvFrame } from '../TvFrame';
import './TvLobby.css';

/**
 * TV lobby: a huge QR code and room code for the players to join with, and a tile per player that
 * lights up when they have picked their photos. Photos are picked on the players' own phones.
 */
export function TvLobby({ snapshot }: ScreenProps) {
  const joinUrl = `${window.location.origin}/r/${snapshot.roomCode}`;
  return (
    <TvFrame title="Lobby" hostControls={snapshot.hostControls}>
      <div className="tv-lobby">
        <section className="tv-invite" aria-label="Sådan deltager du">
          <p className="tv-lead">Deltag på {window.location.host} med rumkoden</p>
          <p className="tv-join-code">{snapshot.roomCode}</p>
          <div className="tv-qr">
            <QRCodeSVG
              value={joinUrl}
              size={256}
              level="M"
              marginSize={2}
              title={`QR-kode til rum ${snapshot.roomCode}`}
            />
          </div>
          <p className="tv-lead">Scan QR med mobilkameraet</p>
        </section>
        <ul className="tv-roster">
          {snapshot.players.map((player) => (
            <PlayerTile key={player.id} player={player} />
          ))}
        </ul>
      </div>
    </TvFrame>
  );
}

/** One player's tile: emoji and name in their colour, and whether they are ready. */
function PlayerTile({ player }: { player: Player }) {
  const style = usePlayerColorStyle(player.colorIndex);
  const ready = player.photosReady;
  return (
    <li className={ready ? 'tv-player tv-player-ready' : 'tv-player'} style={style}>
      <span className="tv-player-emoji" aria-hidden="true">
        {player.emoji}
      </span>
      <span className="tv-player-name">{player.name}</span>
      <span className="tv-player-status">{ready ? 'Klar ✅' : 'Vælger billeder…'}</span>
    </li>
  );
}
