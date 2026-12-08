import { RoundTokenSchema } from '@foto-roulette/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PhotoStore } from './photo-store.js';
import { RoundTokenRegistry } from './round-token-registry.js';

let store: PhotoStore;
let tokens: RoundTokenRegistry;

beforeEach(() => {
  store = new PhotoStore();
  tokens = new RoundTokenRegistry(store);
});

describe('RoundTokenRegistry', () => {
  it('issues unique URL-safe tokens of 128 bits', () => {
    const issued = Array.from({ length: 1000 }, (_, round) => tokens.issue('ABCD', 'p', round));

    expect(new Set(issued).size).toBe(issued.length);
    for (const token of issued) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(Buffer.from(token, 'base64url')).toHaveLength(16);
      expect(RoundTokenSchema.safeParse(token).success).toBe(true);
    }
  });

  it('starts a token as hidden and moves it between states', () => {
    const token = tokens.issue('ABCD', 'photo', 3);
    expect(tokens.lookup(token)).toEqual({
      code: 'ABCD',
      photoId: 'photo',
      roundIndex: 3,
      state: 'hidden',
    });

    for (const state of ['active', 'revealed', 'replay', 'hidden'] as const) {
      expect(tokens.setServable('ABCD', 3, state)).toBe(true);
      expect(tokens.lookup(token)?.state).toBe(state);
    }
  });

  it('only changes the round that is named', () => {
    const first = tokens.issue('ABCD', 'a', 0);
    const second = tokens.issue('ABCD', 'b', 1);
    const elsewhere = tokens.issue('WXYZ', 'c', 0);

    tokens.setServable('ABCD', 0, 'active');

    expect(tokens.lookup(first)?.state).toBe('active');
    expect(tokens.lookup(second)?.state).toBe('hidden');
    expect(tokens.lookup(elsewhere)?.state).toBe('hidden');
  });

  it('reports a round without a token', () => {
    tokens.issue('ABCD', 'a', 0);

    expect(tokens.setServable('ABCD', 1, 'active')).toBe(false);
    expect(tokens.setServable('WXYZ', 0, 'active')).toBe(false);
  });

  it('revokes the previous token when a round is issued again', () => {
    const old = tokens.issue('ABCD', 'a', 0);
    const fresh = tokens.issue('ABCD', 'b', 0);

    expect(tokens.lookup(old)).toBeNull();
    expect(tokens.lookup(fresh)?.photoId).toBe('b');
  });

  it('revokes only the tokens of the given room', () => {
    const gone = tokens.issue('ABCD', 'a', 0);
    const kept = tokens.issue('WXYZ', 'b', 0);

    tokens.revokeRoom('ABCD');

    expect(tokens.lookup(gone)).toBeNull();
    expect(tokens.setServable('ABCD', 0, 'active')).toBe(false);
    expect(tokens.lookup(kept)).not.toBeNull();
  });

  it('follows the store when it drops a room or everything', () => {
    const first = tokens.issue('ABCD', 'a', 0);
    const second = tokens.issue('WXYZ', 'b', 0);

    store.deleteRoom('ABCD');
    expect(tokens.lookup(first)).toBeNull();
    expect(tokens.lookup(second)).not.toBeNull();

    store.clear();
    expect(tokens.lookup(second)).toBeNull();
  });
});
