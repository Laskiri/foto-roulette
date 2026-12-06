import type { Player, ReplayItem, RoomCode } from '@foto-roulette/shared';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PlayerBadge } from '../../ui';
import { formatSeconds, photoUrl } from './format';

/** Horizontal distance in px that counts as a swipe. */
export const SWIPE_THRESHOLD = 40;
/** If `scrollend` never arrives (older browsers), stop ignoring scroll events after this. */
const SETTLE_FALLBACK_MS = 700;

/** *📸 Genvisning af billeder*: swipeable (scroll-snap, pointer events) and keyboard operable. */
export function Replay({
  roomCode,
  replay,
  players,
}: {
  roomCode: RoomCode;
  replay: readonly ReplayItem[];
  players: readonly Player[];
}) {
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  /** The active mouse or pen drag. Touch is left to native scroll-snap. */
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  /** Set while a programmatic scroll settles: scroll events then carry no new information. */
  const settling = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = replay.length - 1;
  const find = (id: string) => players.find((p) => p.id === id);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  if (replay.length === 0) return null;

  const endSettling = () => {
    clearTimeout(settleTimer.current);
    settling.current = null;
  };

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(last, next));
    setIndex(clamped);
    const el = track.current;
    if (!el) return;
    settling.current = clamped;
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(endSettling, SETTLE_FALLBACK_MS);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    el.scrollTo?.({ left: clamped * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || !event.isPrimary) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    gesture.current = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      goTo(index + (dx < 0 ? 1 : -1));
    }
  };
  const clearGesture = () => {
    gesture.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(index + 1);
    else if (event.key === 'ArrowLeft') goTo(index - 1);
    else if (event.key === 'Home') goTo(0);
    else if (event.key === 'End') goTo(last);
    else return;
    event.preventDefault();
  };
  // Native touch scrolling moves the track itself: follow it, except while we are scrolling it.
  const onScroll = () => {
    clearGesture();
    const el = track.current;
    if (settling.current !== null || !el || el.clientWidth <= 0) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <section className="replay" aria-labelledby="replay-title">
      <h2 id="replay-title">📸 Genvisning af billeder</h2>
      <div
        ref={track}
        className="replay-track"
        role="group"
        aria-roledescription="karrusel"
        aria-label="Billeder fra spillet"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={clearGesture}
        onPointerLeave={clearGesture}
        onScrollEnd={endSettling}
        onScroll={onScroll}
      >
        {replay.map((item, i) => {
          const owner = find(item.ownerPlayerId);
          const fastest = item.fastestGuesser && find(item.fastestGuesser.playerId);
          return (
            <figure
              key={item.roundToken}
              className="replay-item"
              aria-roledescription="billede"
              aria-label={`Billede ${i + 1} af ${replay.length}`}
              data-active={i === index}
            >
              <img
                className="replay-photo"
                src={photoUrl(roomCode, item.roundToken)}
                alt={`Runde ${item.roundNumber}${owner ? `, taget af ${owner.name}` : ''}`}
                loading="lazy"
                draggable={false}
              />
              <figcaption className="replay-caption">
                <span>
                  Taget af {owner ? <PlayerBadge player={owner} /> : 'ukendt'}
                  {item.isPlanted && ' 🌱'}
                </span>
                <span>{Math.round(item.accuracyPercent)} % gættede rigtigt</span>
                <span>
                  {item.fastestGuesser && fastest ? (
                    <>
                      Hurtigste gæt: <PlayerBadge player={fastest} />{' '}
                      {formatSeconds(item.fastestGuesser.reactionMs)}
                    </>
                  ) : (
                    'Ingen gættede rigtigt'
                  )}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <div className="replay-nav">
        <button
          type="button"
          className="button button-secondary"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          aria-label="Forrige billede"
        >
          ‹
        </button>
        <span aria-live="polite">
          {index + 1} / {replay.length}
        </span>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => goTo(index + 1)}
          disabled={index === last}
          aria-label="Næste billede"
        >
          ›
        </button>
      </div>
      <p className="replay-privacy">
        🔒 Billederne er kun synlige for rummet og slettes, når værten afslutter spillet.
      </p>
    </section>
  );
}
