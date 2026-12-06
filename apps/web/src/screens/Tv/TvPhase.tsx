import type { ScreenProps } from '../types';
import { TvDeleted } from './phases/TvDeleted';
import { TvFinal } from './phases/TvFinal';
import { TvLobby } from './phases/TvLobby';
import { TvReveal } from './phases/TvReveal';
import { TvRound } from './phases/TvRound';
import { TvScoreboard } from './phases/TvScoreboard';

/** Maps a room phase to its TV layout. */
export function TvPhase({ snapshot }: ScreenProps) {
  switch (snapshot.phase) {
    case 'LOBBY':
      return <TvLobby snapshot={snapshot} />;
    // One component for both, so that the preloaded photo stays mounted when the timer starts.
    case 'ROUND_PREPARE':
    case 'ROUND_ACTIVE':
      return <TvRound snapshot={snapshot} />;
    case 'ROUND_REVEAL':
      return <TvReveal snapshot={snapshot} />;
    case 'SCOREBOARD':
      return <TvScoreboard snapshot={snapshot} />;
    case 'FINAL_RESULTS':
      return <TvFinal snapshot={snapshot} />;
    case 'ROOM_DELETED':
      return <TvDeleted />;
  }
}
