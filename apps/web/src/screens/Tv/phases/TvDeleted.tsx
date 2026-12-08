import { useRoomState } from '../../../app/session';
import { TvFrame } from '../TvFrame';

export function TvDeleted() {
  const { deletedReason } = useRoomState();
  return (
    <TvFrame title="Rummet er slettet">
      {deletedReason === 'idle' && (
        <p className="tv-lead">Rummet blev lukket, fordi der ikke skete noget.</p>
      )}
      <p className="tv-lead">🔒 Rummet er lukket og alle billeder er slettet</p>
    </TvFrame>
  );
}
