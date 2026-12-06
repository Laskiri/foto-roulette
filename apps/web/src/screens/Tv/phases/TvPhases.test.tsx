import {
  AVATAR_EMOJIS,
  RoomSnapshotSchema,
  type Player,
  type RoomSnapshot,
} from '@foto-roulette/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../mocks/fixtures';
import { secondsLeft, timerFraction } from './countdown';
import { TvLobby } from './TvLobby';
import { TvRing } from './TvRing';

const NAMES = [
  'Sofie',
  'Mikkel',
  'Jonas',
  'Freja',
  'Kasper',
  'Emma',
  'Oliver',
  'Ida',
  'Noah',
  'Clara',
  'Frederik',
  'Maja',
  'Anton',
  'Laura',
  'Viktor',
  'Alberte',
];

/** A snapshot with `count` players, every second one ready, colours 0 to count − 1. */
function crowded(snapshot: RoomSnapshot, count: number): RoomSnapshot {
  const template = snapshot.players[0]!;
  const players: Player[] = Array.from({ length: count }, (_, index) => ({
    ...template,
    id: `p${index + 1}`,
    name: NAMES[index % NAMES.length]!,
    emoji: AVATAR_EMOJIS[index % AVATAR_EMOJIS.length]!,
    colorIndex: index,
    isHost: index === 0,
    photosReady: index % 2 === 0,
  }));
  return RoomSnapshotSchema.parse({ ...snapshot, players });
}

describe('TvLobby', () => {
  it('shows the room code, a QR code to join and a tile per player', () => {
    const snapshot = crowded(mockSnapshot('LOBBY', { viewer: 'tv' }), 6);
    render(<TvLobby snapshot={snapshot} />);

    expect(screen.getByText(snapshot.roomCode)).toBeTruthy();
    expect(screen.getByTitle(`QR-kode til rum ${snapshot.roomCode}`)).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getAllByText('Klar ✅')).toHaveLength(3);
    expect(screen.getAllByText('Vælger billeder…')).toHaveLength(3);
  });

  it('fits 16 players, each with a name and status', () => {
    const snapshot = crowded(mockSnapshot('LOBBY', { viewer: 'tv' }), 16);
    render(<TvLobby snapshot={snapshot} />);

    const tiles = screen.getAllByRole('listitem');
    expect(tiles).toHaveLength(16);
    for (const [index, tile] of tiles.entries()) {
      const scope = within(tile);
      expect(scope.getByText(snapshot.players[index]!.name)).toBeTruthy();
      expect(scope.getByText(index % 2 === 0 ? 'Klar ✅' : 'Vælger billeder…')).toBeTruthy();
    }
  });
});

describe('TvRing', () => {
  const now = 1_000_000;

  it('is full and shows no number before the timer starts', () => {
    const { container } = render(<TvRing startTs={null} endTs={null} serverTs={now} />);

    expect(container.querySelector('.tv-ring-number')).toBeNull();
    expect(container.querySelector('.tv-ring-bar')?.getAttribute('stroke-dashoffset')).toBe('0');
  });

  it('counts whole seconds from the server timestamps', () => {
    const { container } = render(<TvRing startTs={now} endTs={now + 12_400} serverTs={now} />);

    expect(container.querySelector('.tv-ring-number')?.textContent).toBe('13');
    expect(container.querySelector('.tv-ring-warning')).toBeNull();
  });

  it('turns to the warning colour in the last five seconds', () => {
    const { container } = render(<TvRing startTs={now} endTs={now + 5_000} serverTs={now} />);

    expect(container.querySelector('.tv-ring-warning')).not.toBeNull();
  });
});

describe('timing helpers', () => {
  it('goes from full to empty over the round', () => {
    expect(timerFraction(0, 10_000, 0)).toBe(1);
    expect(timerFraction(0, 10_000, 2_500)).toBe(0.75);
    expect(timerFraction(0, 10_000, 20_000)).toBe(0);
    expect(timerFraction(5, 5, 5)).toBe(0);
  });

  it('rounds the seconds left up and never goes below zero', () => {
    expect(secondsLeft(10_000, 9_001)).toBe(1);
    expect(secondsLeft(10_000, 10_000)).toBe(0);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
  });
});
