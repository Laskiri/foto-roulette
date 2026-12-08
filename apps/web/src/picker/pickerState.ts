// Pure state of the photo picker: which photos are in the batch, which are drawn and which are left.
// No React, no DOM APIs beyond the `File` and `Blob` handles it carries around.
import {
  DEFAULT_PLAY_SET_SIZE,
  MAX_PICK_PHOTOS,
  MAX_UPLOAD_PHOTOS,
  MIN_UPLOAD_PHOTOS,
} from '@foto-roulette/shared';
import type { SanitizeResult } from './sanitize';

/** Extra files that may be decoded per draw to replace unreadable ones. */
export const MAX_REPLACEMENT_DRAWS = 4;

/** Returns a number in [0, 1), like `Math.random`. */
export type Rng = () => number;

export interface PickerLimits {
  /** Files accepted into one batch. */
  maxPick: number;
  minPhotos: number;
  recommendedPhotos: number;
  maxPhotos: number;
}

export interface PickerSettings {
  /** Photos drawn from the batch. */
  playSetSize: number;
  /** Lets the player plant one photo of the play set (`RoomSettings.plantMode`). */
  plantMode: boolean;
}

export interface PickerConfig {
  limits: PickerLimits;
  settings: PickerSettings;
  rng: Rng;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Fills in defaults and keeps every value within the bounds of the shared contract. */
export function resolveConfig(
  limits: Partial<PickerLimits> = {},
  settings: Partial<PickerSettings> = {},
  rng: Rng = Math.random,
): PickerConfig {
  const maxPick = clamp(limits.maxPick ?? MAX_PICK_PHOTOS, 1, MAX_PICK_PHOTOS);
  const minPhotos = clamp(
    limits.minPhotos ?? MIN_UPLOAD_PHOTOS,
    MIN_UPLOAD_PHOTOS,
    MAX_UPLOAD_PHOTOS,
  );
  const maxPhotos = clamp(limits.maxPhotos ?? MAX_UPLOAD_PHOTOS, minPhotos, MAX_UPLOAD_PHOTOS);
  const recommendedPhotos = clamp(
    limits.recommendedPhotos ?? DEFAULT_PLAY_SET_SIZE,
    minPhotos,
    maxPhotos,
  );
  const playSetSize = clamp(settings.playSetSize ?? DEFAULT_PLAY_SET_SIZE, minPhotos, maxPhotos);
  return {
    limits: { maxPick, minPhotos, recommendedPhotos, maxPhotos },
    settings: { playSetSize, plantMode: settings.plantMode ?? false },
    rng,
  };
}

export interface BatchPhoto {
  id: number;
  file: File;
}

export interface PendingPhoto extends BatchPhoto {
  status: 'pending';
}

/** A sanitized photo. It deliberately holds no reference to the original file. */
export interface ReadyPhoto {
  status: 'ready';
  id: number;
  blob: Blob;
  width: number;
  height: number;
}

export type DrawnPhoto = PendingPhoto | ReadyPhoto;

export interface PickerState {
  /** Photos in the batch that have never been drawn. Drawing removes a photo for good. */
  undrawn: readonly BatchPhoto[];
  /** The current play set, in grid order. */
  drawn: readonly DrawnPhoto[];
  /** Identifies every file ever accepted, so a photo that was already shown cannot be re-added. */
  knownFiles: ReadonlySet<string>;
  nextId: number;
  /** The one planted photo of the play set, if any. */
  plantedId: number | null;
  /** Drawn files that could not be sanitized. */
  skipped: number;
  /** Replacements for unreadable files drawn since the last draw started. */
  replacements: number;
  /** True when an unreadable file was left unreplaced because of {@link MAX_REPLACEMENT_DRAWS}. */
  replacementCapHit: boolean;
  /** Files of the latest selection that did not fit in the batch. */
  overLimit: number;
  /** Files of the latest selection that were already in the batch. */
  duplicates: number;
}

export interface SanitizeOutcome {
  id: number;
  result: SanitizeResult;
}

export type PickerAction =
  | { type: 'add'; files: readonly File[] }
  | { type: 'veto'; id: number }
  | { type: 'redraw' }
  /** Plants a ready photo, moving the plant from any other, or unplants it if already planted. */
  | { type: 'plant'; id: number }
  | { type: 'sanitized'; outcomes: readonly SanitizeOutcome[] };

export const initialPickerState: PickerState = {
  undrawn: [],
  drawn: [],
  knownFiles: new Set(),
  nextId: 1,
  plantedId: null,
  skipped: 0,
  replacements: 0,
  replacementCapHit: false,
  overLimit: 0,
  duplicates: 0,
};

/** Deterministic for a deterministic `config.rng`. Returns `state` itself when nothing changes. */
export function pickerReducer(
  state: PickerState,
  action: PickerAction,
  config: PickerConfig,
): PickerState {
  const next = reduce(state, action, config);
  // A planted photo that left the play set, by veto or redraw, is no longer planted.
  if (next.plantedId === null || next.drawn.some((photo) => photo.id === next.plantedId)) {
    return next;
  }
  return { ...next, plantedId: null };
}

function reduce(state: PickerState, action: PickerAction, config: PickerConfig): PickerState {
  switch (action.type) {
    case 'add':
      return add(state, action.files, config);
    case 'veto':
      return veto(state, action.id, config.rng);
    case 'redraw':
      return redraw(state, config);
    case 'plant':
      return plant(state, action.id, config);
    case 'sanitized':
      return applyOutcomes(state, action.outcomes, config.rng);
  }
}

export const isPending = (photo: DrawnPhoto): photo is PendingPhoto => photo.status === 'pending';
export const isReady = (photo: DrawnPhoto): photo is ReadyPhoto => photo.status === 'ready';

/** Size of the play set a redraw would produce. */
export function redrawSize(state: PickerState, { settings }: PickerConfig): number {
  return Math.min(settings.playSetSize, state.drawn.length + state.undrawn.length);
}

/** Files ever accepted into the batch. Ids are handed out in order, one per accepted file. */
export const acceptedCount = (state: PickerState) => state.nextId - 1;

/** True once every photo of a non-empty batch has been shown. */
export function isBatchExhausted(state: PickerState): boolean {
  return acceptedCount(state) > 0 && state.undrawn.length === 0;
}

// A browser gives no identity to a picked file, so this is a best-effort match.
const fileKey = (file: File) => JSON.stringify([file.name, file.size, file.lastModified]);

function add(state: PickerState, files: readonly File[], config: PickerConfig): PickerState {
  if (files.length === 0) return state;
  const room = Math.max(config.limits.maxPick - acceptedCount(state), 0);
  const knownFiles = new Set(state.knownFiles);
  const added: BatchPhoto[] = [];
  let duplicates = 0;
  let overLimit = 0;
  for (const file of files) {
    const key = fileKey(file);
    if (knownFiles.has(key)) {
      duplicates += 1;
    } else if (added.length >= room) {
      overLimit += 1;
    } else {
      knownFiles.add(key);
      added.push({ id: state.nextId + added.length, file });
    }
  }
  // A selection that brings nothing new starts no draw, so it cannot renew the replacement cap.
  if (added.length === 0) return { ...state, overLimit, duplicates };

  const missing = Math.max(config.settings.playSetSize - state.drawn.length, 0);
  const { taken, rest } = draw([...state.undrawn, ...added], missing, config.rng);
  return {
    ...state,
    undrawn: rest,
    drawn: [...state.drawn, ...taken],
    knownFiles,
    nextId: state.nextId + added.length,
    replacements: 0,
    replacementCapHit: false,
    overLimit,
    duplicates,
  };
}

function veto(state: PickerState, id: number, rng: Rng): PickerState {
  const index = state.drawn.findIndex((photo) => photo.id === id);
  if (index === -1) return state;
  const { taken, rest } = draw(state.undrawn, 1, rng);
  // A veto during processing belongs to the running draw, so it does not renew the allowance.
  const replacements = state.drawn.some(isPending) ? state.replacements : 0;
  return {
    ...state,
    undrawn: rest,
    drawn: state.drawn.toSpliced(index, 1, ...taken),
    replacements,
  };
}

function plant(state: PickerState, id: number, { settings }: PickerConfig): PickerState {
  if (!settings.plantMode) return state;
  if (!state.drawn.some((photo) => photo.id === id && isReady(photo))) return state;
  return { ...state, plantedId: state.plantedId === id ? null : id };
}

function redraw(state: PickerState, config: PickerConfig): PickerState {
  if (state.undrawn.length === 0) return state;
  const size = redrawSize(state, config);
  const { taken, rest } = draw(state.undrawn, size, config.rng);
  // When too few new photos are left, some current ones stay so the play set does not shrink.
  const kept = state.drawn.slice(state.drawn.length - (size - taken.length));
  return {
    ...state,
    undrawn: rest,
    drawn: [...kept, ...taken],
    replacements: 0,
    replacementCapHit: false,
  };
}

function applyOutcomes(
  state: PickerState,
  outcomes: readonly SanitizeOutcome[],
  rng: Rng,
): PickerState {
  let { undrawn, skipped, replacements, replacementCapHit } = state;
  const drawn = [...state.drawn];
  let changed = false;
  for (const { id, result } of outcomes) {
    const index = drawn.findIndex((photo) => photo.id === id);
    // The photo may have been vetoed or redrawn while it was being processed.
    if (index === -1 || drawn[index]?.status !== 'pending') continue;
    changed = true;
    if (result.ok) {
      const { blob, width, height } = result;
      drawn[index] = { status: 'ready', id, blob, width, height };
    } else {
      const allowed = replacements < MAX_REPLACEMENT_DRAWS;
      const { taken, rest } = draw(undrawn, allowed ? 1 : 0, rng);
      if (!allowed && undrawn.length > 0) replacementCapHit = true;
      undrawn = rest;
      replacements += taken.length;
      skipped += 1;
      drawn.splice(index, 1, ...taken);
    }
  }
  return changed ? { ...state, undrawn, drawn, skipped, replacements, replacementCapHit } : state;
}

/** Moves up to `count` random photos out of `pool`. */
function draw(pool: readonly BatchPhoto[], count: number, rng: Rng) {
  const rest = [...pool];
  const taken: PendingPhoto[] = [];
  while (taken.length < count && rest.length > 0) {
    const index = Math.min(Math.floor(rng() * rest.length), rest.length - 1);
    for (const { id, file } of rest.splice(index, 1)) taken.push({ status: 'pending', id, file });
  }
  return { taken, rest };
}
