import { RoomSnapshotSchema, SUPERLATIVE_LABELS, type RoomSnapshot } from '@foto-roulette/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOCK_ROOM_CODE, mockSnapshot } from '../../../mocks/fixtures';
import { roundPhotoUrl } from '../../../ui/roundPhoto';
import { TvFinal } from './TvFinal';

function finalOf({ hostControls = false }: { hostControls?: boolean } = {}): RoomSnapshot {
  return RoomSnapshotSchema.parse({
    ...mockSnapshot('FINAL_RESULTS', { viewer: 'tv' }),
    hostControls,
  });
}

/** Sixteen players, the most a room holds, with one long name. */
function sixteenPlayers(): RoomSnapshot {
  const base = finalOf();
  const players = Array.from({ length: 16 }, (_, i) => ({
    ...base.players[i % base.players.length]!,
    id: `p${i + 1}`,
    name: i === 0 ? 'Bartholomæusina Kristoffersdottir' : `Spiller ${i + 1}`,
    colorIndex: i,
  }));
  return {
    ...base,
    players,
    finalResults: {
      ...base.finalResults!,
      rankings: players.map((p, i) => ({
        playerId: p.id,
        rank: i + 1,
        score: 1000 - i * 10,
        maxStreak: 0,
      })),
    },
  };
}

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: reduce,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('TvFinal', () => {
  it('shows the top three on the podium, with sixteen players', () => {
    const { container } = render(<TvFinal snapshot={sixteenPlayers()} />);

    const podium = within(screen.getByRole('list', { name: 'Top tre' })).getAllByRole('listitem');
    expect(podium).toHaveLength(3);
    expect(podium[0]?.getAttribute('data-rank')).toBe('1');
    expect(container.querySelectorAll('.tv-final-step')).toHaveLength(3);
    expect(podium[0]?.textContent).toContain('Bartholomæusina Kristoffersdottir');
  });

  it('gives each awarded superlative its Danish label and leaves out the others', () => {
    render(<TvFinal snapshot={finalOf()} />);

    expect(screen.getByText(SUPERLATIVE_LABELS.lightning)).toBeTruthy();
    expect(screen.getByText(SUPERLATIVE_LABELS.unstoppable)).toBeTruthy();
    expect(screen.getByText(SUPERLATIVE_LABELS.master_detective)).toBeTruthy();
    expect(screen.queryByText(SUPERLATIVE_LABELS.most_mysterious)).toBeNull();
    expect(screen.getByText('1340 ms i gennemsnit')).toBeTruthy();
    expect(screen.getByText('4 i træk')).toBeTruthy();
    expect(screen.getByText('80 %')).toBeTruthy();
  });

  it('cycles the replay photos every six seconds', () => {
    vi.useFakeTimers();
    render(<TvFinal snapshot={finalOf()} />);
    const photo = () => screen.getByRole('img', { name: /Billede fra runde/ });

    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0001'),
    );
    act(() => {
      vi.advanceTimersByTime(5900);
    });
    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0001'),
    );
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0002'),
    );
    expect(screen.getByText(/2 \/ 2/)).toBeTruthy();
  });

  it('browses the replay with the arrow keys when the host controls the TV', () => {
    render(<TvFinal snapshot={finalOf({ hostControls: true })} />);
    const photo = () => screen.getByRole('img', { name: /Billede fra runde/ });

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0002'),
    );
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0001'),
    );
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(photo().getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0002'),
    );
  });

  it('ignores the arrow keys without host controls', () => {
    render(<TvFinal snapshot={finalOf()} />);

    fireEvent.keyDown(window, { key: 'ArrowRight' });

    expect(screen.getByRole('img', { name: /Billede fra runde/ }).getAttribute('src')).toBe(
      roundPhotoUrl(MOCK_ROOM_CODE, 'mock-round-token-0001'),
    );
  });

  it('shows confetti unless the viewer prefers reduced motion', () => {
    mockReducedMotion(false);
    const { container, unmount } = render(<TvFinal snapshot={finalOf()} />);
    expect(container.querySelectorAll('.tv-confetti-piece').length).toBeGreaterThan(0);
    unmount();

    mockReducedMotion(true);
    const reduced = render(<TvFinal snapshot={finalOf()} />);
    expect(reduced.container.querySelectorAll('.tv-confetti-piece')).toHaveLength(0);
  });
});
