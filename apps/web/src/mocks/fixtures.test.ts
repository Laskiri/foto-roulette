import { RoomPhaseSchema, RoomSnapshotSchema } from '@foto-roulette/shared';
import { describe, expect, it, vi } from 'vitest';
import { mockSnapshot, type MockViewer } from './fixtures';
import { startMockFromUrl } from './harness';

const viewers: MockViewer[] = ['host', 'guest', 'tv', 'host-tv'];

describe.each(RoomPhaseSchema.options)('%s fixture', (phase) => {
  it.each(viewers)('is a valid snapshot for %s', (viewer) => {
    const snapshot = mockSnapshot(phase, { viewer });

    // `toEqual` also catches fields the schema would strip.
    expect(RoomSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(snapshot.phase).toBe(phase);
  });
});

describe('startMockFromUrl', () => {
  const history = { replaceState: vi.fn() };

  it('does nothing without a known phase', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(startMockFromUrl({ pathname: '/', search: '' }, history)).toBeNull();
    expect(startMockFromUrl({ pathname: '/', search: '?mock=nope' }, history)).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([
    ['/', '?mock=ROUND_ACTIVE', '/r/K7P4?mock=ROUND_ACTIVE', 'player'],
    ['/', '?mock=lobby&as=guest', '/r/K7P4?mock=lobby&as=guest', 'player'],
    ['/tv/ABCD', '?mock=LOBBY', '/tv/K7P4?mock=LOBBY', 'tv'],
  ])('starts a mock room from %s%s', async (pathname, search, expectedUrl, role) => {
    const replaceState = vi.fn();

    const session = startMockFromUrl({ pathname, search }, { replaceState })!;

    await vi.waitFor(() => expect(session.store.getState().connection).toBe('online'));
    expect(session.store.getState().identity?.role).toBe(role);
    expect(replaceState).toHaveBeenCalledWith(null, '', expectedUrl);
    session.dispose();
  });
});
