import type { Player } from '@foto-roulette/shared';
import type { CSSProperties } from 'react';
import { usePlayerColorStyle } from '../../../theme';
import { PlayerBadge } from '../../../ui';
import type { ScreenProps } from '../../types';
import { AutoAdvanceNote } from '../AutoAdvanceNote';
import { possessive } from '../possessive';
import { TvFrame } from '../TvFrame';
import './reveal.css';
import { tallyVotes, type VoteRow } from './revealVotes';

/** Above this many candidates the chart drops the voter names to fit the screen. */
const DENSE_ROWS = 8;

/** TV reveal: the owner in the spotlight, and who guessed whom as bars in player colours. */
export function TvReveal({ snapshot }: ScreenProps) {
  const { reveal, players } = snapshot;
  const owner = players.find((p) => p.id === reveal?.ownerPlayerId);
  const correct = reveal?.results.filter((r) => r.outcome === 'correct').length ?? 0;
  const tally = reveal ? tallyVotes(reveal, players) : null;
  const dense = (tally?.rows.length ?? 0) > DENSE_ROWS;
  return (
    <TvFrame title="Afsløring" roomCode={snapshot.roomCode} hostControls={snapshot.hostControls}>
      <div className="tv-reveal">
        <section className="tv-spotlight" aria-label="Rigtig ejer">
          {owner && (
            <>
              <p className="tv-spotlight-emoji" aria-hidden="true">
                {owner.emoji}
              </p>
              <p className="tv-headline">
                Det var {possessive(owner.name)} billede! {owner.emoji}
              </p>
              <p>
                <PlayerBadge player={owner} />
              </p>
            </>
          )}
          {reveal?.isPlanted && <p className="tv-planted">🌱 PLANTET FOTO!</p>}
          <p className="tv-lead">
            {correct} / {reveal?.results.length ?? 0} gættede rigtigt
          </p>
          <AutoAdvanceNote autoAdvance={reveal?.autoAdvance} />
        </section>
        {tally && (
          <section className="tv-votes" aria-labelledby="tv-votes-title">
            <h2 id="tv-votes-title" className="tv-votes-title">
              Stemmefordeling
            </h2>
            {tally.rows.length > 0 ? (
              <ol className="tv-vote-list" data-dense={dense || undefined}>
                {tally.rows.map((row, index) => (
                  <VoteBar key={row.candidate.id} row={row} index={index} />
                ))}
              </ol>
            ) : (
              <p className="tv-lead">Ingen nåede at gætte</p>
            )}
            {tally.timeouts > 0 && <p className="tv-lead">{tally.timeouts} svarede ikke i tide</p>}
          </section>
        )}
      </div>
    </TvFrame>
  );
}

function VoteBar({ row, index }: { row: VoteRow; index: number }) {
  const colors = usePlayerColorStyle(row.candidate.colorIndex);
  const style = { ...colors, '--value': `${row.barPercent}%`, '--i': index } as CSSProperties;
  return (
    <li className="tv-vote" style={style}>
      <span className="tv-vote-name">
        <span aria-hidden="true">{row.candidate.emoji}</span> {row.candidate.name}
        {row.isOwner && <span className="tv-owner-tag">Rigtig ejer</span>}
      </span>
      <span className="tv-vote-track">
        <span className="tv-vote-fill" />
      </span>
      <span className="tv-vote-count">
        {row.votes}
        <span className="tv-word"> {row.votes === 1 ? 'stemme' : 'stemmer'}</span> · {row.percent}%
      </span>
      {row.voters.length > 0 && (
        <span className="tv-vote-voters">
          <span className="tv-label">Gættede:</span>{' '}
          {row.voters.map((voter) => (
            <VoterChip key={voter.id} voter={voter} />
          ))}
        </span>
      )}
    </li>
  );
}

function VoterChip({ voter }: { voter: Player }) {
  return (
    <span className="tv-chip" style={usePlayerColorStyle(voter.colorIndex)}>
      <span aria-hidden="true">{voter.emoji}</span>
      <span className="tv-chip-name"> {voter.name}</span>
    </span>
  );
}
