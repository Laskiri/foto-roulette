import type { Player, ScoreboardEntry } from '@foto-roulette/shared';
import { useEffect, useMemo, useState, type RefCallback } from 'react';
import { useRoomState, useSession } from '../../app/session';
import { usePlayerColorStyle } from '../../theme';
import { Button, Screen } from '../../ui';
import type { ScreenProps } from '../types';
import { formatPoints, rankChange, secondsUntil, sortByRank } from './ranking';
import { useRankAnimation } from './useRankAnimation';
import './Scoreboard.css';

/** Streaks start at two correct answers in a row, as in scoring. */
export const STREAK_PILL_MIN = 2;

/** Resultattavle, shown after each round until the next one starts. */
export function Scoreboard({ snapshot }: ScreenProps) {
  const session = useSession();
  const { serverOffsetMs } = useRoomState();
  const scoreboard = snapshot.scoreboard;
  const rows = useMemo(() => sortByRank(scoreboard?.entries ?? []), [scoreboard]);
  const { register } = useRankAnimation(rows);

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
  const autoAdvanceAt = scoreboard.autoAdvance.autoAdvanceAt;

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
          autoAdvanceAt={autoAdvanceAt}
          serverOffsetMs={serverOffsetMs}
          onPause={() => session.send({ type: 'host_pause' })}
          onResume={() => session.send({ type: 'host_resume' })}
          onNext={() => session.send({ type: 'host_next' })}
        />
      )}
    </Screen>
  );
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
        {entry.streak >= STREAK_PILL_MIN && (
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
  autoAdvanceAt,
  serverOffsetMs,
  onPause,
  onResume,
  onNext,
}: {
  /** `null` exactly when paused. */
  autoAdvanceAt: number | null;
  serverOffsetMs: number;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
}) {
  const paused = autoAdvanceAt === null;
  return (
    <section className="host-bar" aria-label="Værtens knapper">
      <p className="host-status">
        {autoAdvanceAt === null ? (
          'På pause'
        ) : (
          <Countdown until={autoAdvanceAt} serverOffsetMs={serverOffsetMs} />
        )}
      </p>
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

/**
 * "Næste runde om N s" until `until` (server time). Mounted only while a countdown runs, so every
 * resume starts from a fresh clock reading instead of the one from before the pause.
 */
function Countdown({ until, serverOffsetMs }: { until: number; serverOffsetMs: number }) {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + serverOffsetMs), 250);
    return () => clearInterval(timer);
  }, [serverOffsetMs]);
  return <>Næste runde om {secondsUntil(until, now)} s</>;
}
