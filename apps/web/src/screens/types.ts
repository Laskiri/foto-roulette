import type { RoomSnapshot } from '@foto-roulette/shared';

/** What every in-room screen receives. Use `useSession()` to send commands. */
export interface ScreenProps {
  snapshot: RoomSnapshot;
}
