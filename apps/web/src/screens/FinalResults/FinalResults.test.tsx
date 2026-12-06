import { RoomSnapshotSchema, type RoomSnapshot } from '@foto-roulette/shared';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../app/session';
import { mockSnapshot, type MockViewer } from '../../mocks/fixtures';
import type { RoomSession } from '../../net';
import { ThemeProvider } from '../../theme';
import { RoomDeleted } from '../RoomDeleted/RoomDeleted';
import { FinalResults } from './FinalResults';

afterEach(cleanup);

function snapshot(viewer: MockViewer = 'host'): RoomSnapshot {
  return RoomSnapshotSchema.parse(mockSnapshot('FINAL_RESULTS', { viewer }));
}

function renderFinal(snap: RoomSnapshot) {
  const send = vi.fn(() => true);
  render(
    <ThemeProvider>
      <SessionContext.Provider value={{ send } as unknown as RoomSession}>
        <FinalResults snapshot={snap} />
      </SessionContext.Provider>
    </ThemeProvider>,
  );
  return send;
}

function mockMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('FinalResults', () => {
  it('shows the podium, the given superlatives and hides the missing one', () => {
    renderFinal(snapshot());

    const podium = screen.getByRole('region', { name: 'Podie' });
    expect(within(podium).getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('⚡ Lynhurtig')).toBeTruthy();
    expect(screen.getByText('🔥 Ustoppelig')).toBeTruthy();
    expect(screen.getByText('🕵️ Mesterdetektiv')).toBeTruthy();
    expect(screen.queryByText('🎭 Mest mystiske')).toBeNull();
  });

  it('renders confetti, but none under prefers-reduced-motion', () => {
    mockMotion(false);
    renderFinal(snapshot());
    expect(screen.getByTestId('confetti')).toBeTruthy();
    cleanup();

    mockMotion(true);
    renderFinal(snapshot());
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  describe('Genvisning', () => {
    it('loads photos from the round tokens and shows owner, accuracy, fastest and privacy', () => {
      renderFinal(snapshot());

      expect(screen.getByRole('heading', { name: '📸 Genvisning af billeder' })).toBeTruthy();
      const images = screen.getAllByRole('img', { hidden: true });
      expect(images[0]?.getAttribute('src')).toBe('/api/rooms/K7P4/photo/mock-round-token-0001');
      expect(images[1]?.getAttribute('src')).toBe('/api/rooms/K7P4/photo/mock-round-token-0002');
      expect(screen.getByText('60 % gættede rigtigt')).toBeTruthy();
      expect(screen.getByText('Ingen gættede rigtigt')).toBeTruthy();
      expect(screen.getByText(/Hurtigste gæt:/)).toBeTruthy();
      expect(screen.getByText(/Billederne er kun synlige for rummet/)).toBeTruthy();
    });

    it('moves with a swipe', () => {
      renderFinal(snapshot());
      const track = screen.getByRole('group', { name: 'Billeder fra spillet' });
      expect(screen.getByText('1 / 2')).toBeTruthy();

      fireEvent.pointerDown(track, { clientX: 300, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(track, { clientX: 100, pointerId: 1, isPrimary: true });
      expect(screen.getByText('2 / 2')).toBeTruthy();

      fireEvent.pointerDown(track, { clientX: 100, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(track, { clientX: 110, pointerId: 1, isPrimary: true });
      expect(screen.getByText('2 / 2')).toBeTruthy();

      fireEvent.pointerDown(track, { clientX: 100, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(track, { clientX: 300, pointerId: 1, isPrimary: true });
      expect(screen.getByText('1 / 2')).toBeTruthy();
    });

    it('rejects a vertical drag and a mismatched pointer id', () => {
      renderFinal(snapshot());
      const track = screen.getByRole('group', { name: 'Billeder fra spillet' });

      fireEvent.pointerDown(track, { clientX: 300, clientY: 0, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(track, { clientX: 200, clientY: 300, pointerId: 1, isPrimary: true });
      expect(screen.getByText('1 / 2')).toBeTruthy();

      fireEvent.pointerDown(track, { clientX: 300, clientY: 0, pointerId: 1, isPrimary: true });
      fireEvent.pointerUp(track, { clientX: 100, clientY: 0, pointerId: 2, isPrimary: true });
      expect(screen.getByText('1 / 2')).toBeTruthy();
    });

    it('leaves touch to native scrolling', () => {
      renderFinal(snapshot());
      const track = screen.getByRole('group', { name: 'Billeder fra spillet' });

      fireEvent.pointerDown(track, {
        clientX: 300,
        pointerId: 1,
        isPrimary: true,
        pointerType: 'touch',
      });
      fireEvent.pointerUp(track, { clientX: 100, pointerId: 1, isPrimary: true });
      expect(screen.getByText('1 / 2')).toBeTruthy();
    });

    it('does not advance when the track scrolled before pointerup', () => {
      renderFinal(snapshot());
      const track = screen.getByRole('group', { name: 'Billeder fra spillet' });

      fireEvent.pointerDown(track, { clientX: 300, pointerId: 1, isPrimary: true });
      fireEvent.scroll(track);
      fireEvent.pointerUp(track, { clientX: 100, pointerId: 1, isPrimary: true });
      expect(screen.getByText('1 / 2')).toBeTruthy();
    });

    it('ignores scroll events while a programmatic scroll settles', () => {
      vi.useFakeTimers();
      try {
        renderFinal(snapshot());
        const track = screen.getByRole('group', { name: 'Billeder fra spillet' });
        Object.defineProperty(track, 'clientWidth', { value: 300 });
        Object.defineProperty(track, 'scrollLeft', { value: 0, writable: true });

        fireEvent.keyDown(track, { key: 'ArrowRight' });
        fireEvent.scroll(track); // still at 0 mid-scroll
        expect(screen.getByText('2 / 2')).toBeTruthy();

        fireEvent(track, new Event('scrollend'));
        track.scrollLeft = 300;
        fireEvent.scroll(track);
        expect(screen.getByText('2 / 2')).toBeTruthy();

        // The fallback timer also ends the settling.
        fireEvent.keyDown(track, { key: 'ArrowLeft' });
        act(() => void vi.advanceTimersByTime(1000));
        track.scrollLeft = 300;
        fireEvent.scroll(track);
        expect(screen.getByText('2 / 2')).toBeTruthy();
      } finally {
        vi.useRealTimers();
      }
    });

    it('rounds a fractional accuracy', () => {
      const snap = snapshot();
      snap.finalResults!.replay[0]!.accuracyPercent = 66.666;
      renderFinal(snap);
      expect(screen.getByText('67 % gættede rigtigt')).toBeTruthy();
    });

    it('moves with the arrow keys and stays within bounds', () => {
      renderFinal(snapshot());
      const track = screen.getByRole('group', { name: 'Billeder fra spillet' });

      fireEvent.keyDown(track, { key: 'ArrowLeft' });
      expect(screen.getByText('1 / 2')).toBeTruthy();
      fireEvent.keyDown(track, { key: 'ArrowRight' });
      expect(screen.getByText('2 / 2')).toBeTruthy();
      fireEvent.keyDown(track, { key: 'ArrowRight' });
      expect(screen.getByText('2 / 2')).toBeTruthy();
      fireEvent.keyDown(track, { key: 'ArrowLeft' });
      expect(screen.getByText('1 / 2')).toBeTruthy();
    });
  });

  describe('host controls', () => {
    it('puts Annullér before the destructive button and stays open when offline', () => {
      const send = renderFinal(snapshot());
      send.mockReturnValue(false);

      fireEvent.click(screen.getByRole('button', { name: /Afslut & slet alle billeder/ }));
      const names = within(screen.getByRole('alertdialog'))
        .getAllByRole('button')
        .map((b) => b.textContent);
      expect(names).toEqual(['Annullér', 'Ja, slet alt']);

      fireEvent.click(screen.getByRole('button', { name: 'Ja, slet alt' }));
      expect(screen.getByRole('alert').textContent).toMatch(/Ingen forbindelse/);
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    });

    it('gives a TV with host controls no play again or delete', () => {
      renderFinal(snapshot('host-tv'));
      expect(screen.getByText(/Venter på, at værten vælger/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Spil igen/ })).toBeNull();
    });

    it('asks for confirmation before play again, then sends host_play_again', () => {
      const send = renderFinal(snapshot());

      fireEvent.click(screen.getByRole('button', { name: 'Spil igen (nye billeder)' }));
      expect(send).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Ja, spil igen' }));
      expect(send).toHaveBeenCalledWith({ type: 'host_play_again' });
    });

    it('asks for confirmation before deleting, and can be cancelled', () => {
      const send = renderFinal(snapshot());

      fireEvent.click(screen.getByRole('button', { name: /Afslut & slet alle billeder/ }));
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      expect(send).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Annullér' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(send).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /Afslut & slet alle billeder/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Ja, slet alt' }));
      expect(send).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledWith({ type: 'host_delete_room' });
    });

    it('shows non-hosts a waiting text instead of the buttons', () => {
      renderFinal(snapshot('guest'));

      expect(screen.getByText(/Venter på, at værten vælger/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Spil igen/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /slet alle billeder/ })).toBeNull();
    });
  });
});

describe('deleted state', () => {
  it('tells every client the room is closed and the photos are deleted', () => {
    render(<RoomDeleted reason={null} onHome={() => undefined} />);

    expect(screen.getByText('🔒 Rummet er lukket og alle billeder er slettet')).toBeTruthy();
  });
});
