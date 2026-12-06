import type { Player, ScoreboardEntry } from '@foto-roulette/shared';
import { useEffect, useMemo, useState, type RefCallback } from 'react';
import { useRoomState, useSession } from '../../app/session';
import { usePlayerColorStyle } from '../../theme';
import { Button, Screen } from '../../ui';
import type { ScreenProps } from '../types';
import { formatPoints, rankChange, secondsUntil, sortByRank } from './ranking';
import { useRankAnimation } from './useRankAnimation';
import './Scoreboard.css';

/** Resultattavle, shown after each round until the next one starts. */
export function Scoreboard({ snapshot }: ScreenProps) {
  const session = useSession();
  const { serverOffsetMs } = useRoomState();
  const scoreboard = snapshot.scoreboard;
  const autoAdvanceAt = scoreboard?.autoAdvance.autoAdvanceAt ?? null;
  const now = useServerNow(serverOffsetMs, autoAdvanceAt !== null);
  const rows = useMemo(() => sortByRank(scoreboard?.entries ?? []), [scoreboard]);
  const { register } = useRankAnimation(rows.map((entry) => entry.playerId));

  if (!scoreboard) {
    return (
      <Screen title="Resultattavle">
        <p>Venter på resultaterne…</p>
      </Screen>
    );
  }

  const isHost =
    snapshot.hostControls ||
    snapshot.players.some((player) => player.isHost && player.id === snapshot.you?.playerId);

  return (
    <Screen title="Resultattavle">
      <p className="scoreboard-round">
        Runde {scoreboard.roundNumber} / {scoreboard.roundCount}
      </p>
      <ol className="scoreboard-list">
        {rows.map((entry) => {
          const player = snapshot.players.find((p) => p.id === entry.playerId);
          return player ? (
            <ScoreRow
              key={entry.playerId}
              entry={entry}
              player={player}
              rowRef={register(entry.playerId)}
            />
          ) : null;
        })}
      </ol>
      {isHost && (
        <HostBar
          paused={autoAdvanceAt === null}
          secondsLeft={autoAdvanceAt === null ? null : secondsUntil(autoAdvanceAt, now)}
          onPause={() => session.send({ type: 'host_pause' })}
          onResume={() => session.send({ type: 'host_resume' })}
          onNext={() => session.send({ type: 'host_next' })}
        />
      )}
    </Screen>
  );
}

/** Server time, ticking four times a second. Only ticks while a countdown runs. */
function useServerNow(serverOffsetMs: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now() + serverOffsetMs), 250);
    return () => clearInterval(timer);
  }, [running, serverOffsetMs]);
  return now;
}

function ScoreRow({
  entry,
  player,
  rowRef,
}: {
  entry: ScoreboardEntry;
  player: Player;
  rowRef: RefCallback<HTMLLIElement>;
}) {
  const colors = usePlayerColorStyle(player.colorIndex);
  return (
    <li className="score-row" style={colors} ref={rowRef}>
      <span className="score-rank">{entry.rank}</span>
      <span className="score-avatar" aria-hidden="true">
        {player.emoji}
      </span>
      <span className="score-who">
        <span className="score-name">{player.name}</span>
        {entry.streak > 0 && (
          <span className="streak-pill" role="img" aria-label={`${entry.streak} i træk`}>
            🔥 {entry.streak}x
          </span>
        )}
      </span>
      <span className="score-total">{formatPoints(entry.score)}</span>
      <span className={entry.delta > 0 ? 'score-delta' : 'score-delta score-delta--none'}>
        +{formatPoints(entry.delta)}
      </span>
      <RankArrow change={rankChange(entry)} />
    </li>
  );
}

function RankArrow({ change }: { change: number | null }) {
  if (change === null) return <span className="score-arrow" />;
  if (change === 0) {
    return (
      <span className="score-arrow score-arrow--same" role="img" aria-label="Uændret plads">
        –
      </span>
    );
  }
  const places = Math.abs(change);
  const label = `${change > 0 ? 'Rykket op' : 'Rykket ned'} ${places} ${places === 1 ? 'plads' : 'pladser'}`;
  return (
    <span
      className={change > 0 ? 'score-arrow score-arrow--up' : 'score-arrow score-arrow--down'}
      role="img"
      aria-label={label}
    >
      {change > 0 ? '↑' : '↓'}
      {places}
    </span>
  );
}

function HostBar({
  paused,
  secondsLeft,
  onPause,
  onResume,
  onNext,
}: {
  paused: boolean;
  /** `null` when there is no countdown, which is exactly when paused. */
  secondsLeft: number | null;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
}) {
  const status = paused
    ? 'På pause'
    : secondsLeft === null
      ? ''
      : `Næste runde om ${secondsLeft} s`;
  return (
    <section className="host-bar" aria-label="Værtens knapper">
      <p className="host-status">{status}</p>
      <div className="host-buttons">
        {paused ? (
          <Button variant="highlight" onClick={onResume}>
            ▶ Fortsæt
          </Button>
        ) : (
          <Button variant="secondary" onClick={onPause}>
            ⏸ Pause
          </Button>
        )}
        <Button variant="primary" onClick={onNext}>
          Næste runde →
        </Button>
      </div>
    </section>
  );
}
