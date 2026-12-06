import { initialRoomState, roomReducer, type RoomAction, type RoomState } from './reducer';

/** A minimal external store around `roomReducer`, read in React with `useSyncExternalStore`. */
export interface RoomStore {
  getState: () => RoomState;
  dispatch: (action: RoomAction) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createRoomStore(initial: RoomState = initialRoomState): RoomStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = roomReducer(state, action);
      if (next === state) return;
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
