import { RouterProvider, type RouterProviderProps } from 'react-router';
import { SessionContext } from './app/session';
import type { RoomSession } from './net';
import { ThemeProvider } from './theme';

export function App({
  session,
  router,
}: {
  session: RoomSession;
  router: RouterProviderProps['router'];
}) {
  return (
    <ThemeProvider>
      <SessionContext value={session}>
        <RouterProvider router={router} />
      </SessionContext>
    </ThemeProvider>
  );
}
