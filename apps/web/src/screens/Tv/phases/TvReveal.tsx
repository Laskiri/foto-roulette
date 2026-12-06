import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { AutoAdvanceNote } from '../AutoAdvanceNote';
import { possessive } from '../possessive';
import { TvFrame } from '../TvFrame';

/** TV reveal. Placeholder for #52, which adds the spotlight and vote chart. */
export function TvReveal({ snapshot }: ScreenProps) {
  const { reveal, players } = snapshot;
  const owner = players.find((p) => p.id === reveal?.ownerPlayerId);
  const correct = reveal?.results.filter((r) => r.outcome === 'correct').length ?? 0;
  return (
    <TvFrame title="Afsløring" roomCode={snapshot.roomCode} hostControls={snapshot.hostControls}>
      {owner && (
        <>
          <p className="tv-headline">
            Det var {possessive(owner.name)} billede! {owner.emoji}
          </p>
          <p className="tv-lead">
            <PlayerBadge player={owner} />
          </p>
        </>
      )}
      {reveal?.isPlanted && <p className="tv-planted">🌱 PLANTET FOTO!</p>}
      <p className="tv-lead">
        {correct} / {reveal?.results.length ?? 0} gættede rigtigt
      </p>
      <AutoAdvanceNote autoAdvance={reveal?.autoAdvance} />
    </TvFrame>
  );
}
