import { APP_NAME, type RoomCode } from '@foto-roulette/shared';
import { useRoomState } from '../../app/session';
import { errorText, Screen } from '../../ui';

/** Hovedmenu. Placeholder for #36. */
export function MainMenu({ initialRoomCode }: { initialRoomCode?: RoomCode }) {
  const { lastError } = useRoomState();
  return (
    <Screen title={APP_NAME}>
      <p>Spillet er på vej. Kom snart tilbage.</p>
      {initialRoomCode && <p>Deltag i rum {initialRoomCode}</p>}
      {lastError && <p role="alert">{errorText(lastError.code)}</p>}
    </Screen>
  );
}
