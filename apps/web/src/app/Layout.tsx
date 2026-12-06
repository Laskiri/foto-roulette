import { Outlet } from 'react-router';
import { ReconnectingPill } from '../ui';
import { useRoomState } from './session';

export function Layout() {
  const { connection } = useRoomState();
  return (
    <>
      <ReconnectingPill visible={connection === 'reconnecting'} />
      <Outlet />
    </>
  );
}
