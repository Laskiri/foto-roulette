import type { Player, ReplayItem, RoomCode } from '@foto-roulette/shared';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PlayerBadge } from '../../ui';
import { formatSeconds, photoUrl } from './format';

/** Horizontal distance in px that counts as a swipe. */
export const SWIPE_THRESHOLD = 40;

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
  const startX = useRef<number | null>(null);
  const last = replay.length - 1;
  const find = (id: string) => players.find((p) => p.id === id);

  if (replay.length === 0) return null;

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(last, next));
    setIndex(clamped);
    const el = track.current;
    el?.scrollTo?.({ left: clamped * el.clientWidth, behavior: 'smooth' });
  };

  const onPointerDown = (event: PointerEvent) => {
    startX.current = event.clientX;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (startX.current === null) return;
    const dx = event.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) >= SWIPE_THRESHOLD) goTo(index + (dx < 0 ? 1 : -1));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(index + 1);
    else if (event.key === 'ArrowLeft') goTo(index - 1);
    else if (event.key === 'Home') goTo(0);
    else if (event.key === 'End') goTo(last);
    else return;
    event.preventDefault();
  };
  // Native touch scrolling moves the track itself: follow it.
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth));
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
        onPointerCancel={() => (startX.current = null)}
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
                <span>{item.accuracyPercent} % gættede rigtigt</span>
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
