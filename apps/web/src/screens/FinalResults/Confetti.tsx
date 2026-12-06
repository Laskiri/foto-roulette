import { useEffect, useState } from 'react';

const PIECES = 28;

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const onChange = () => setReduced(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** Falling confetti in pure CSS. Renders nothing under `prefers-reduced-motion`. */
export function Confetti() {
  const reduced = usePrefersReducedMotion();
  if (reduced) return null;
  return (
    <div className="confetti" aria-hidden="true" data-testid="confetti">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          className={`confetti-piece confetti-piece-${i % 4}`}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${((i * 13) % 20) / 10}s`,
            animationDuration: `${3 + ((i * 7) % 20) / 10}s`,
          }}
        />
      ))}
    </div>
  );
}
