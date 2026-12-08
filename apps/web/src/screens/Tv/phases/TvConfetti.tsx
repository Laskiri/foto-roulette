import type { CSSProperties } from 'react';

const PIECES = 120;

/**
 * A one-off burst of falling pieces over the whole viewport. Pieces are placed from their index,
 * so the burst looks the same on every render. Not rendered under prefers-reduced-motion.
 */
export function TvConfetti({ colors }: { colors: readonly string[] }) {
  return (
    <div className="tv-confetti" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => {
        const style = {
          '--tv-confetti-color': colors[i % colors.length] ?? 'currentColor',
          '--tv-confetti-x': `${(i * 37) % 100}vw`,
          '--tv-confetti-drift': `${((i * 53) % 21) - 10}vw`,
          '--tv-confetti-spin': `${((i * 97) % 720) - 360}deg`,
          animationDelay: `${(i % 24) * 0.12}s`,
          animationDuration: `${3.2 + (i % 7) * 0.35}s`,
        } as CSSProperties;
        return <span key={i} className="tv-confetti-piece" style={style} />;
      })}
    </div>
  );
}
