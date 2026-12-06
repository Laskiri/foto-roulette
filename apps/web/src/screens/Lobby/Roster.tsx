import type { Player, PlayerId } from '@foto-roulette/shared';
import type { ReactNode } from 'react';
import { usePlayerColorStyle } from '../../theme';
import { Button } from '../../ui';

interface RosterProps {
  players: readonly Player[];
  /** The host may remove players who have lost the connection. */
  canKick: boolean;
  online: boolean;
  onKick: (playerId: PlayerId) => void;
}

export function Roster({ players, canKick, online, onKick }: RosterProps) {
  const ready = players.filter((p) => p.photosReady).length;
  return (
    <section aria-labelledby="lobby-roster-title">
      <div className="lobby-roster-head">
        <h2 id="lobby-roster-title" className="lobby-heading">
          Spillere i rummet ({players.length})
        </h2>
        <p className="lobby-ready-count">
          {ready} / {players.length} klar
        </p>
      </div>
      <ul className="lobby-roster">
        {players.map((player) => (
          <RosterPlayer key={player.id} player={player}>
            {canKick && !player.connected && (
              <Button
                variant="secondary"
                className="lobby-kick"
                disabled={!online}
                aria-label={`Fjern ${player.name}`}
                onClick={() => onKick(player.id)}
              >
                Fjern
              </Button>
            )}
          </RosterPlayer>
        ))}
      </ul>
    </section>
  );
}

function RosterPlayer({ player, children }: { player: Player; children: ReactNode }) {
  const classes = ['lobby-player', !player.connected && 'lobby-player-offline'];
  return (
    <li
      className={classes.filter(Boolean).join(' ')}
      style={usePlayerColorStyle(player.colorIndex)}
    >
      <span className="lobby-avatar" aria-hidden="true">
        {player.emoji}
      </span>
      <div className="lobby-player-text">
        <span className="lobby-player-name">{player.name}</span>
        <span className={player.photosReady ? 'lobby-status lobby-status-ready' : 'lobby-status'}>
          {player.photosReady ? 'Klar ✅' : 'Vælger billeder…'}
        </span>
        {!player.connected && <span className="lobby-offline">Ikke forbundet</span>}
      </div>
      {children}
    </li>
  );
}
