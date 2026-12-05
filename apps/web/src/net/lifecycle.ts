import type { RoomSession } from './session';

/** Rejoins when a hidden or offline page comes back. Returns a function that removes the hooks. */
export function bindPageLifecycle(
  session: Pick<RoomSession, 'wake'>,
  page: Document = document,
  host: Window = window,
): () => void {
  let hiddenAt: number | null = null;
  const onVisibility = () => {
    if (page.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    session.wake(hiddenAt === null ? 0 : Date.now() - hiddenAt);
    hiddenAt = null;
  };
  // A network change leaves the old socket dead, however briefly we were away.
  const onOnline = () => session.wake(Number.POSITIVE_INFINITY);
  page.addEventListener('visibilitychange', onVisibility);
  host.addEventListener('online', onOnline);
  return () => {
    page.removeEventListener('visibilitychange', onVisibility);
    host.removeEventListener('online', onOnline);
  };
}
