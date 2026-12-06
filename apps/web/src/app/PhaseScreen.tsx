import type { RoomSnapshot } from '@foto-roulette/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { FinalResults } from '../screens/FinalResults/FinalResults';
import { Lobby } from '../screens/Lobby/Lobby';
import { PhotoSelect } from '../screens/PhotoSelect/PhotoSelect';
import { Reveal } from '../screens/Reveal/Reveal';
import { RoomDeleted } from '../screens/RoomDeleted/RoomDeleted';
import { Round } from '../screens/Round/Round';
import { Scoreboard } from '../screens/Scoreboard/Scoreboard';
import type { ScreenProps } from '../screens/types';
import { useRoomState, useSession } from './session';

/** The one place that maps a room phase to a screen. */
export function PhaseScreen({ snapshot }: { snapshot: RoomSnapshot }) {
  switch (snapshot.phase) {
    case 'LOBBY':
      return <LobbyPhase snapshot={snapshot} />;
    case 'ROUND_PREPARE':
    case 'ROUND_ACTIVE':
      return <Round snapshot={snapshot} />;
    case 'ROUND_REVEAL':
      return <Reveal snapshot={snapshot} />;
    case 'SCOREBOARD':
      return <Scoreboard snapshot={snapshot} />;
    case 'FINAL_RESULTS':
      return <FinalResults snapshot={snapshot} />;
    case 'ROOM_DELETED':
      return <DeletedPhase />;
  }
}

/** Switches between the lobby and the player's own photo picking, both within `LOBBY`. */
function LobbyPhase({ snapshot }: ScreenProps) {
  const [picking, setPicking] = useState(false);
  return picking ? (
    <PhotoSelect snapshot={snapshot} onDone={() => setPicking(false)} />
  ) : (
    <Lobby snapshot={snapshot} onPickPhotos={() => setPicking(true)} />
  );
}

function DeletedPhase() {
  const session = useSession();
  const { deletedReason } = useRoomState();
  const navigate = useNavigate();
  const goHome = () => {
    void navigate('/', { replace: true });
    session.leave();
  };
  return <RoomDeleted reason={deletedReason} onHome={goHome} />;
}
