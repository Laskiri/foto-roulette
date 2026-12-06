import { MIN_PLAYERS } from '@foto-roulette/shared';
import { useRoomState, useSession } from '../../app/session';
import type { RoomCommand } from '../../net';
import { Button, errorText, Screen } from '../../ui';
import type { ScreenProps } from '../types';
import { GameSettings } from './GameSettings';
import { Invite } from './Invite';
import { Roster } from './Roster';
import './lobby.css';

/** The room before the game: invite friends, follow who is ready and, as host, set up and start. */
export function Lobby({ snapshot, onPickPhotos }: ScreenProps & { onPickPhotos: () => void }) {
  const session = useSession();
  const { connection, lastError } = useRoomState();
  const { players, settings, game, roomCode } = snapshot;
  const isHost = players.some((p) => p.id === snapshot.you?.playerId && p.isHost);
  const online = connection === 'online';
  const canStart = players.filter((p) => p.photosReady).length >= MIN_PLAYERS;

  const send = (command: RoomCommand) => {
    session.clearError();
    session.send(command);
  };

  return (
    <Screen title="Lobby">
      {isHost && <p className="lobby-host-pill">Du er vært</p>}
      <Invite roomCode={roomCode} />
      <Roster
        players={players}
        canKick={isHost}
        online={online}
        onKick={(playerId) => send({ type: 'host_kick_player', playerId })}
      />
      <GameSettings
        settings={settings}
        editable={isHost}
        online={online}
        onChange={(patch) => send({ type: 'update_settings', settings: patch })}
      />
      <a
        className="button button-secondary lobby-link"
        href={`/tv/${roomCode}`}
        target="_blank"
        rel="noopener"
      >
        📺 Åbn storskærm
      </a>
      {game?.roundCountAdjusted && (
        <p className="lobby-warning">
          ⚠️ Der er ikke billeder nok til {settings.roundCount} runder. Antallet af runder er sat
          ned til {game.roundCount}.
        </p>
      )}
      <Button variant="secondary" className="lobby-pick" onClick={onPickPhotos}>
        Vælg dine billeder →
      </Button>
      {lastError && (
        <p className="lobby-error" role="alert">
          {errorText(lastError.code)}
        </p>
      )}
      {isHost ? (
        <div className="lobby-start">
          <Button
            disabled={!online || !canStart}
            aria-describedby={canStart ? undefined : 'lobby-start-hint'}
            onClick={() => send({ type: 'host_start_game' })}
          >
            Start spillet! 🎲
          </Button>
          {!canStart && (
            <p id="lobby-start-hint" className="lobby-hint">
              Spillet kan startes, så snart mindst {MIN_PLAYERS} spillere er klar.
            </p>
          )}
        </div>
      ) : (
        <p className="lobby-hint">Venter på, at værten starter spillet…</p>
      )}
    </Screen>
  );
}
