import type { RoomCode } from '@foto-roulette/shared';
import type { ReactNode } from 'react';

/** The frame of every TV view: exactly one viewport, with a heading and the room code. */
export function TvFrame({
  title,
  roomCode,
  hostControls = false,
  children,
}: {
  title: string;
  roomCode?: RoomCode;
  hostControls?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="tv">
      <header className="tv-header">
        <h1 className="tv-title">{title}</h1>
        {roomCode && <p className="tv-code">Rum {roomCode}</p>}
      </header>
      <div className="tv-body">{children}</div>
      {hostControls && (
        <p className="tv-host-badge">
          <strong>Værtsstyring</strong> Mellemrum: pause · →: næste · F: fuld skærm
        </p>
      )}
    </main>
  );
}
