import type { RoomSnapshot } from '@foto-roulette/shared';
import type { RoomCommand } from '../../net';

/**
 * What `key` does in `snapshot` for a TV with host controls, or null for nothing. Like the host bar
 * on reveal and scoreboard: Space pauses or resumes, → and Enter go to next.
 */
export function hostCommand(key: string, snapshot: RoomSnapshot): RoomCommand | null {
  const autoAdvance = (snapshot.reveal ?? snapshot.scoreboard)?.autoAdvance;
  if (!autoAdvance) return null;
  switch (key) {
    case ' ':
      return { type: autoAdvance.paused ? 'host_resume' : 'host_pause' };
    case 'ArrowRight':
    case 'Enter':
      return { type: 'host_next' };
    default:
      return null;
  }
}
