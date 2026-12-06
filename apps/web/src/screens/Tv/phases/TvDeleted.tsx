import { useRoomState } from '../../../app/session';
import { TvFrame } from '../TvFrame';

export function TvDeleted() {
  const { deletedReason } = useRoomState();
  return (
    <TvFrame title="Rummet er slettet">
      <p className="tv-lead">
        {deletedReason === 'idle' && 'Rummet blev lukket, fordi der ikke skete noget. '}
        Alle billeder er slettet.
      </p>
    </TvFrame>
  );
}
