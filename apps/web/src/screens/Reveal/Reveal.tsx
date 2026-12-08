import type { Reveal as RevealState, RoomSnapshot } from '@foto-roulette/shared';
import { Screen } from '../../ui';
import { useSession } from '../../app/session';
import type { ScreenProps } from '../types';
import { HostBar } from './HostBar';
import { ResultCard } from './ResultCard';
import { findPlayer, possessive, viewerView } from './reveal';
import { useSecondsLeft } from './useSecondsLeft';
import { VoteChips } from './VoteChips';
import './Reveal.css';

/** Afsløringsskærm: who owned the photo, how the viewer did, who guessed whom, and host controls. */
export function Reveal({ snapshot }: ScreenProps) {
  if (!snapshot.reveal) return <Screen title="Afsløring" />;
  return <RevealBody snapshot={snapshot} reveal={snapshot.reveal} />;
}

function RevealBody({ snapshot, reveal }: { snapshot: RoomSnapshot; reveal: RevealState }) {
  const session = useSession();
  const secondsLeft = useSecondsLeft(reveal.autoAdvance, snapshot.serverTs);
  const owner = findPlayer(snapshot.players, reveal.ownerPlayerId);
  const me = findPlayer(snapshot.players, snapshot.you?.playerId);
  const canControl = snapshot.hostControls || me?.isHost === true;
  const view = viewerView(snapshot, reveal);

  return (
    <Screen title="Afsløring">
      <p className="reveal-round">{`Runde ${reveal.roundNumber} / ${reveal.roundCount}`}</p>
      {owner && (
        <h2 className="reveal-banner">{`Det var ${possessive(owner.name)} billede! ${owner.emoji}`}</h2>
      )}
      {reveal.isPlanted && <p className="reveal-badge">🌱 PLANTET FOTO!</p>}
      <ResultCard view={view} />
      <VoteChips players={snapshot.players} results={reveal.results} />
      {canControl && (
        <HostBar
          paused={reveal.autoAdvance.paused}
          secondsLeft={secondsLeft}
          onTogglePause={() =>
            session.send({ type: reveal.autoAdvance.paused ? 'host_resume' : 'host_pause' })
          }
          onNext={() => session.send({ type: 'host_next' })}
        />
      )}
    </Screen>
  );
}
