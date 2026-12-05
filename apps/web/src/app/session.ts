import { createContext, useContext, useSyncExternalStore } from 'react';
import type { RoomSession } from '../net';
import type { RoomState } from '../store';

export const SessionContext = createContext<RoomSession | null>(null);

export function useSession(): RoomSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error('No room session provided');
  return session;
}

/** The whole room state. Re-renders on every change. */
export function useRoomState(): RoomState {
  const { store } = useSession();
  return useSyncExternalStore(store.subscribe, store.getState);
}
