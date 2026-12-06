import { useState } from 'react';
import { useSession } from '../../app/session';
import { Button, Card, Screen } from '../../ui';
import type { ScreenProps } from '../types';
import { Confetti } from './Confetti';
import './FinalResults.css';
import { Podium } from './Podium';
import { Replay } from './Replay';
import { Superlatives } from './Superlatives';

type Pending = 'play_again' | 'delete' | null;

/** Afslutningsskærm: podium, priser, genvisning and the host's play again / delete choice. */
export function FinalResults({ snapshot }: ScreenProps) {
  const session = useSession();
  const [pending, setPending] = useState<Pending>(null);
  const results = snapshot.finalResults;
  const you = snapshot.players.find((p) => p.id === snapshot.you?.playerId);
  const isHost = you?.isHost === true || snapshot.hostControls;

  const confirm = () => {
    session.send({ type: pending === 'delete' ? 'host_delete_room' : 'host_play_again' });
    setPending(null);
  };

  return (
    <Screen title="Slutresultat">
      <Confetti />
      {results && (
        <>
          <Podium rankings={results.rankings} players={snapshot.players} />
          <Superlatives superlatives={results.superlatives} players={snapshot.players} />
          <Replay roomCode={snapshot.roomCode} replay={results.replay} players={snapshot.players} />
        </>
      )}
      {!isHost ? (
        <Card>
          <p className="final-waiting">Venter på, at værten vælger, hvad der sker nu …</p>
        </Card>
      ) : pending ? (
        <Card>
          <div role="alertdialog" aria-labelledby="confirm-text" className="final-confirm">
            <p id="confirm-text">
              {pending === 'delete'
                ? 'Er du sikker? Rummet lukkes, og alle billeder slettes for altid.'
                : 'Er du sikker? Alle billeder slettes, og I starter forfra med nye billeder.'}
            </p>
            <Button variant={pending === 'delete' ? 'primary' : 'highlight'} onClick={confirm}>
              {pending === 'delete' ? 'Ja, slet alt' : 'Ja, spil igen'}
            </Button>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Annullér
            </Button>
          </div>
        </Card>
      ) : (
        <div className="final-actions">
          <Button variant="highlight" onClick={() => setPending('play_again')}>
            Spil igen (nye billeder)
          </Button>
          <Button variant="secondary" onClick={() => setPending('delete')}>
            Afslut &amp; slet alle billeder 🔒
          </Button>
        </div>
      )}
    </Screen>
  );
}
