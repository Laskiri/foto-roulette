import type { PointsBreakdown as Points } from '@foto-roulette/shared';

/** Where a round's points came from. Rows with no points are left out. */
export function PointsBreakdown({ points }: { points: Points }) {
  const rows: { key: keyof Omit<Points, 'total'>; label: string }[] = [
    { key: 'base', label: 'Basis' },
    { key: 'speed', label: 'Hurtighed' },
    { key: 'streak', label: 'Stribe' },
    { key: 'bluff', label: 'Bluff-bonus' },
  ];
  const shown = rows.filter((row) => points[row.key] > 0);
  if (shown.length === 0) return null;
  return (
    <ul className="points-breakdown">
      {shown.map((row) => (
        <li key={row.key}>
          <span className="points-breakdown-value">+{points[row.key]}</span> {row.label}
        </li>
      ))}
    </ul>
  );
}
