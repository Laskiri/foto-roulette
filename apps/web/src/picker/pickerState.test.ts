import { DEFAULT_PLAY_SET_SIZE, MAX_PICK_PHOTOS } from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import {
  acceptedCount,
  initialPickerState,
  isBatchExhausted,
  isPending,
  MAX_REPLACEMENT_DRAWS,
  pickerReducer,
  redrawSize,
  resolveConfig,
  type PickerAction,
  type PickerConfig,
  type PickerState,
} from './pickerState';
import { seededRng } from './testRng';

const files = (count: number, prefix = 'photo') =>
  Array.from(
    { length: count },
    (_, i) => new File(['x'], `${prefix}-${i}.jpg`, { lastModified: 1 }),
  );

const config = (playSetSize = DEFAULT_PLAY_SET_SIZE, rng = seededRng()) =>
  resolveConfig({}, { playSetSize }, rng);

const run = (state: PickerState, cfg: PickerConfig, ...actions: PickerAction[]) =>
  actions.reduce((current, action) => pickerReducer(current, action, cfg), state);

const picked = (count: number, cfg = config()) =>
  run(initialPickerState, cfg, { type: 'add', files: files(count) });

const ids = (state: PickerState) => state.drawn.map((photo) => photo.id);

const success = (id: number) => ({
  id,
  result: { ok: true as const, blob: new Blob([String(id)]), width: 4, height: 3 },
});
const failure = (id: number) => ({
  id,
  result: { ok: false as const, reason: 'decode_failed' as const },
});

describe('resolveConfig', () => {
  it('defaults to the shared constants', () => {
    expect(resolveConfig()).toMatchObject({
      limits: { maxPick: 100, minPhotos: 5, recommendedPhotos: 16, maxPhotos: 30 },
      settings: { playSetSize: 16 },
    });
  });

  it('keeps values within the shared bounds', () => {
    const wide = resolveConfig({ maxPick: 500, minPhotos: 1, maxPhotos: 99 }, { playSetSize: 99 });
    expect(wide.limits).toMatchObject({ maxPick: 100, minPhotos: 5, maxPhotos: 30 });
    expect(wide.settings.playSetSize).toBe(30);
    expect(resolveConfig({}, { playSetSize: 1 }).settings.playSetSize).toBe(5);
  });
});

describe('drawing', () => {
  it('draws the play set from the batch without duplicates', () => {
    const state = picked(40);

    expect(state.drawn).toHaveLength(16);
    expect(state.undrawn).toHaveLength(24);
    expect(new Set([...ids(state), ...state.undrawn.map((p) => p.id)]).size).toBe(40);
  });

  it('draws at random, repeatably for the same RNG', () => {
    expect(ids(picked(40, config(16, seededRng(7))))).toEqual(
      ids(picked(40, config(16, seededRng(7)))),
    );
    expect(ids(picked(40, config(16, seededRng(7))))).not.toEqual(
      ids(picked(40, config(16, seededRng(8)))),
    );
  });

  it('draws a whole batch that is smaller than the play set', () => {
    expect(picked(3).drawn).toHaveLength(3);
  });

  it('tops the play set up when more files are added', () => {
    const cfg = config();
    const first = picked(10, cfg);

    const state = run(first, cfg, { type: 'add', files: files(10, 'more') });

    expect(state.drawn).toHaveLength(16);
    expect(state.drawn.slice(0, 10)).toEqual(first.drawn);
    expect(state.undrawn).toHaveLength(4);
  });

  it('ignores an empty selection', () => {
    expect(run(initialPickerState, config(), { type: 'add', files: [] })).toBe(initialPickerState);
  });
});

describe('batch limit', () => {
  it('ignores files beyond the cap and counts them', () => {
    const state = picked(MAX_PICK_PHOTOS + 12);

    expect(state.knownFiles.size).toBe(MAX_PICK_PHOTOS);
    expect(state.drawn.length + state.undrawn.length).toBe(MAX_PICK_PHOTOS);
    expect(state.overLimit).toBe(12);
  });

  it('applies the cap across selections', () => {
    const cfg = config();

    const state = run(picked(90, cfg), cfg, { type: 'add', files: files(15, 'more') });

    expect(state.knownFiles.size).toBe(100);
    expect(state.overLimit).toBe(5);
  });

  it('does not add a file twice, so a vetoed photo cannot come back', () => {
    const cfg = config(5);
    const first = picked(5, cfg);

    const state = run(
      first,
      cfg,
      { type: 'veto', id: ids(first)[0]! },
      { type: 'add', files: files(5) },
    );

    expect(state.drawn).toHaveLength(4);
    expect(state.undrawn).toHaveLength(0);
    expect(state.duplicates).toBe(5);
  });
});

describe('duplicate files', () => {
  it('accepts identical files within one selection only once', () => {
    const state = run(initialPickerState, config(), {
      type: 'add',
      files: [...files(3), ...files(3)],
    });

    expect(state.drawn).toHaveLength(3);
    expect(acceptedCount(state)).toBe(3);
    expect(state.knownFiles.size).toBe(3);
    expect(state.duplicates).toBe(3);
    expect(state.overLimit).toBe(0);
  });

  it('cannot push the batch past the cap', () => {
    const cfg = config();
    const twice = [...files(60), ...files(60)];

    const state = run(
      initialPickerState,
      cfg,
      { type: 'add', files: twice },
      { type: 'add', files: files(60, 'more') },
    );

    expect(acceptedCount(state)).toBe(MAX_PICK_PHOTOS);
    expect(state.drawn.length + state.undrawn.length).toBe(MAX_PICK_PHOTOS);
    expect(state.overLimit).toBe(20);
  });

  it('starts no draw for a selection that brings nothing new', () => {
    const cfg = config();
    const first = picked(20, cfg);
    const vetoedAll = { ...first, drawn: [] };

    const state = run(vetoedAll, cfg, { type: 'add', files: files(2) });

    expect(state).toEqual({ ...vetoedAll, duplicates: 2 });
  });
});

describe('veto', () => {
  it('replaces the photo in place with an undrawn one', () => {
    const cfg = config();
    const before = picked(40, cfg);
    const vetoed = ids(before)[3]!;

    const after = run(before, cfg, { type: 'veto', id: vetoed });

    const replacement = ids(after)[3]!;
    expect(before.undrawn.map((p) => p.id)).toContain(replacement);
    expect(ids(after).toSpliced(3, 1)).toEqual(ids(before).toSpliced(3, 1));
    expect(after.undrawn).toHaveLength(23);
  });

  it('never shows a photo twice, until the batch is exhausted', () => {
    const cfg = config();
    let state = picked(40, cfg);
    const shown = new Set(ids(state));

    while (!isBatchExhausted(state)) {
      state = run(state, cfg, { type: 'veto', id: ids(state)[0]! });
      const fresh = ids(state).filter((id) => !shown.has(id));
      expect(fresh).toHaveLength(1);
      shown.add(fresh[0]!);
    }

    expect(shown.size).toBe(40);
    const last = run(state, cfg, { type: 'veto', id: ids(state)[0]! });
    expect(last.drawn).toHaveLength(15);
  });

  it('ignores a photo that is not drawn', () => {
    const state = picked(20);

    expect(run(state, config(), { type: 'veto', id: 999 })).toBe(state);
  });
});

describe('redraw', () => {
  it('replaces the whole set with photos never shown before', () => {
    const cfg = config();
    const first = picked(48, cfg);

    const second = run(first, cfg, { type: 'redraw' });
    const third = run(second, cfg, { type: 'redraw' });

    const all = [...ids(first), ...ids(second), ...ids(third)];
    expect(all).toHaveLength(48);
    expect(new Set(all).size).toBe(48);
    expect(isBatchExhausted(third)).toBe(true);
  });

  it('keeps some current photos when too few new ones are left', () => {
    const cfg = config();
    const first = picked(20, cfg);

    const second = run(first, cfg, { type: 'redraw' });

    expect(second.drawn).toHaveLength(16);
    expect(ids(second).filter((id) => !ids(first).includes(id))).toHaveLength(4);
    expect(isBatchExhausted(second)).toBe(true);
  });

  it('restores a set that shrank, when new photos allow it', () => {
    const cfg = config(5);
    let state = picked(5, cfg);
    state = run(state, cfg, { type: 'veto', id: ids(state)[0]! });
    state = run(state, cfg, { type: 'add', files: files(20, 'more') });

    expect(redrawSize(state, cfg)).toBe(5);
    expect(run(state, cfg, { type: 'redraw' }).drawn).toHaveLength(5);
  });

  it('does nothing when the batch is exhausted', () => {
    const state = picked(16);

    expect(isBatchExhausted(state)).toBe(true);
    expect(run(state, config(), { type: 'redraw' })).toBe(state);
  });
});

describe('sanitize results', () => {
  it('stores the sanitized output and drops the original file', () => {
    const cfg = config();
    const before = picked(20, cfg);
    const id = ids(before)[0]!;

    const after = run(before, cfg, { type: 'sanitized', outcomes: [success(id)] });

    expect(after.drawn[0]).toMatchObject({ status: 'ready', id, width: 4, height: 3 });
    expect(after.drawn[0]).not.toHaveProperty('file');
  });

  it('skips a failed file and draws another in its place', () => {
    const cfg = config();
    const before = picked(20, cfg);
    const id = ids(before)[2]!;

    const after = run(before, cfg, { type: 'sanitized', outcomes: [failure(id)] });

    expect(after.skipped).toBe(1);
    expect(after.drawn).toHaveLength(16);
    expect(ids(after)).not.toContain(id);
    expect(after.undrawn).toHaveLength(3);
  });

  it('treats a file that stays too large as skipped and draws another', () => {
    const cfg = config();
    const before = picked(20, cfg);
    const id = ids(before)[0]!;

    const after = run(before, cfg, {
      type: 'sanitized',
      outcomes: [{ id, result: { ok: false, reason: 'too_large' } }],
    });

    expect(after.skipped).toBe(1);
    expect(before.undrawn.map((photo) => photo.id)).toContain(ids(after)[0]);
    expect(after.undrawn).toHaveLength(3);
  });

  it('shrinks the set when a file fails and none are left', () => {
    const cfg = config();
    const before = picked(6, cfg);

    const after = run(before, cfg, { type: 'sanitized', outcomes: [failure(ids(before)[0]!)] });

    expect(after.drawn).toHaveLength(5);
  });

  it('ignores results for photos that are no longer drawn', () => {
    const cfg = config();
    const before = picked(20, cfg);
    const id = ids(before)[0]!;
    const vetoed = run(before, cfg, { type: 'veto', id });

    expect(run(vetoed, cfg, { type: 'sanitized', outcomes: [success(id)] })).toBe(vetoed);
  });
});

describe('replacement cap', () => {
  const failPending = (state: PickerState, cfg: PickerConfig) =>
    run(state, cfg, {
      type: 'sanitized',
      outcomes: state.drawn.filter(isPending).map((p) => failure(p.id)),
    });

  /** Fails every pending photo until none are left, and counts the files that were decoded. */
  function failAll(start: PickerState, cfg: PickerConfig) {
    let state = start;
    let decoded = 0;
    while (state.drawn.some(isPending)) {
      decoded += state.drawn.filter(isPending).length;
      state = failPending(state, cfg);
    }
    return { state, decoded };
  }

  it('decodes at most the play set plus the extra files per draw', () => {
    const cfg = config();

    const { state, decoded } = failAll(picked(100, cfg), cfg);

    expect(decoded).toBe(16 + MAX_REPLACEMENT_DRAWS);
    expect(state.drawn).toHaveLength(0);
    expect(state.undrawn).toHaveLength(80);
    expect(state.replacementCapHit).toBe(true);
  });

  it('renews the allowance for a redraw and for more files', () => {
    const cfg = config();
    const first = failAll(picked(60, cfg), cfg).state;

    const redrawn = run(first, cfg, { type: 'redraw' });
    expect(redrawn.replacementCapHit).toBe(false);
    const second = failAll(redrawn, cfg);
    const third = failAll(run(second.state, cfg, { type: 'add', files: files(5, 'more') }), cfg);

    expect(second.decoded).toBe(20);
    expect(third.decoded).toBe(20);
  });

  it('is not renewed by selecting already picked files again', () => {
    const cfg = config();
    const capped = failAll(picked(40, cfg), cfg).state;
    expect(capped.replacementCapHit).toBe(true);

    const state = run(capped, cfg, { type: 'add', files: files(1) });

    expect(state.drawn).toHaveLength(0);
    expect(state.undrawn).toHaveLength(20);
    expect(state.replacements).toBe(MAX_REPLACEMENT_DRAWS);
    expect(state.replacementCapHit).toBe(true);
    expect(state.duplicates).toBe(1);
  });

  it('gives a veto between draws its own allowance', () => {
    const cfg = config(5);
    let state = picked(40, cfg);
    state = run(state, cfg, { type: 'sanitized', outcomes: ids(state).map(success) });

    const { decoded } = failAll(run(state, cfg, { type: 'veto', id: ids(state)[0]! }), cfg);

    expect(decoded).toBe(1 + MAX_REPLACEMENT_DRAWS);
  });

  it('does not renew the allowance for a veto while processing', () => {
    const cfg = config(5);
    let state = failPending(picked(40, cfg), cfg);
    const [first, second] = ids(state);
    state = run(state, cfg, { type: 'sanitized', outcomes: [success(first!)] });
    expect(state.drawn.some((photo) => photo.id === second)).toBe(true);

    const vetoed = run(state, cfg, { type: 'veto', id: first! });

    expect(vetoed.replacements).toBe(state.replacements);
    expect(vetoed.replacements).toBeGreaterThan(0);
  });

  it('is not reported when the batch simply runs out', () => {
    const cfg = config();

    const { state } = failAll(picked(10, cfg), cfg);

    expect(state.replacementCapHit).toBe(false);
  });
});

describe('planting', () => {
  const plantConfig = (playSetSize = 5) =>
    resolveConfig({}, { playSetSize, plantMode: true }, seededRng());
  const readyPlayed = (count: number, cfg = plantConfig()) => {
    const state = picked(count, cfg);
    return run(state, cfg, { type: 'sanitized', outcomes: ids(state).map(success) });
  };

  it('is off unless the room settings turn it on', () => {
    const state = readyPlayed(5, config(5));
    expect(run(state, config(5), { type: 'plant', id: ids(state)[0]! })).toBe(state);
  });

  it('keeps only one photo planted and unplants on a second tap', () => {
    const cfg = plantConfig();
    const state = readyPlayed(5, cfg);
    const [first, second] = ids(state) as [number, number];

    const moved = run(state, cfg, { type: 'plant', id: first }, { type: 'plant', id: second });

    expect(moved.plantedId).toBe(second);
    expect(run(moved, cfg, { type: 'plant', id: second }).plantedId).toBeNull();
  });

  it('ignores pending and unknown photos', () => {
    const cfg = plantConfig();
    const pending = picked(5, cfg);

    expect(run(pending, cfg, { type: 'plant', id: ids(pending)[0]! })).toBe(pending);
    expect(run(pending, cfg, { type: 'plant', id: 999 })).toBe(pending);
  });

  it('clears the plant when the planted photo is vetoed or redrawn', () => {
    const cfg = plantConfig();
    const state = readyPlayed(20, cfg);
    const [first, second] = ids(state) as [number, number];
    const planted = run(state, cfg, { type: 'plant', id: first });

    expect(run(planted, cfg, { type: 'veto', id: second }).plantedId).toBe(first);
    expect(run(planted, cfg, { type: 'veto', id: first }).plantedId).toBeNull();
    expect(run(planted, cfg, { type: 'redraw' }).plantedId).toBeNull();
  });
});
