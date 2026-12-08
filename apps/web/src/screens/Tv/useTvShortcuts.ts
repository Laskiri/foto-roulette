import { useEffect } from 'react';
import { useSession } from '../../app/session';
import type { RoomSession } from '../../net';
import type { RoomState } from '../../store';
import { hostCommand } from './hostCommand';

/**
 * The keyboard of the TV: F toggles fullscreen at any time, and `hostCommand` lists the keys that
 * control the game on a TV with host controls. Keys typed into a form field are left alone.
 */
export function useTvShortcuts(): void {
  const session = useSession();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        if (!event.repeat) toggleFullscreen();
      } else {
        handleHostKey(session, event);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);
}

function handleHostKey(session: RoomSession, event: KeyboardEvent): void {
  // A focused button or link handles its keys itself.
  if (event.target instanceof Element && event.target.closest('button, a[href]')) return;
  const state: RoomState = session.store.getState();
  if (state.identity?.role !== 'tv' || !state.snapshot?.hostControls) return;
  const command = hostCommand(event.key, state.snapshot);
  if (!command) return;
  event.preventDefault();
  // A held key must not skip through several phases.
  if (!event.repeat) session.send(command);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
      null
  );
}

function toggleFullscreen(): void {
  const done = document.fullscreenElement
    ? document.exitFullscreen?.()
    : document.documentElement.requestFullscreen?.();
  // The browser may refuse; there is nothing useful to tell the room.
  done?.catch(() => {});
}
