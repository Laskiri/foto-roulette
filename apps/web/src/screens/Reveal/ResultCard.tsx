import { PointsBreakdown } from './PointsBreakdown';
import { formatSeconds, type ViewerView } from './reveal';

/** The recipient's own outcome: correct, wrong, timed out, or the owner's fooled count. */
export function ResultCard({ view }: { view: ViewerView }) {
  if (view.kind === 'spectator') return null;

  if (view.kind === 'owner') {
    return (
      <section className="result-card result-card-owner">
        <h3 className="result-card-title">
          {view.guessers === 0
            ? 'Ingen gættede på dit billede'
            : `Du narrede ${view.fooled} af ${view.guessers} 🎭`}
        </h3>
        {view.bluff > 0 && (
          <p className="result-card-detail">
            <span className="points-breakdown-value">+{view.bluff}</span> Bluff-bonus
          </p>
        )}
      </section>
    );
  }

  const { result, guessed } = view;
  if (result.outcome === 'timeout') {
    return (
      <section className="result-card result-card-timeout">
        <h3 className="result-card-title">Tiden løb ud! ⏱️</h3>
      </section>
    );
  }

  if (result.outcome === 'wrong') {
    return (
      <section className="result-card result-card-wrong">
        <h3 className="result-card-title">{`Øv! ${result.points.total} point 😅`}</h3>
      </section>
    );
  }

  return (
    <section className="result-card result-card-correct">
      <h3 className="result-card-title">{`Rigtigt! +${result.points.total} point 🎯`}</h3>
      {guessed && result.reactionMs !== null && (
        <p className="result-card-detail">
          {`Du gættede ${guessed.name} på ${formatSeconds(result.reactionMs)} sekunder!`}
        </p>
      )}
      <PointsBreakdown points={result.points} />
    </section>
  );
}
