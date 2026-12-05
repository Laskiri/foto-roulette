import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAY_SET_SIZE,
  DEFAULT_ROOM_SETTINGS,
  MAX_PICK_PHOTOS,
  MAX_UPLOAD_PHOTOS,
  MIN_UPLOAD_PHOTOS,
  PlayerSchema,
  RoomCodeSchema,
  RoomPhaseSchema,
  RoomSettingsPatchSchema,
  RoomSettingsSchema,
  type Player,
} from './room.js';

describe('RoomSettings', () => {
  it('applies the defaults', () => {
    expect(RoomSettingsSchema.parse({})).toEqual(DEFAULT_ROOM_SETTINGS);
    expect(DEFAULT_ROOM_SETTINGS).toEqual({ roundCount: 15, answerSeconds: 5, plantMode: false });
  });

  it.each([
    { roundCount: 10, answerSeconds: 7, plantMode: true },
    { roundCount: 20, answerSeconds: 10, plantMode: false },
  ])('accepts %o', (settings) => {
    expect(RoomSettingsSchema.parse(settings)).toEqual(settings);
  });

  it.each([
    { roundCount: 12 },
    { roundCount: '15' },
    { answerSeconds: 6 },
    { plantMode: 'yes' },
    { unknown: true },
  ])('rejects %o', (settings) => {
    expect(RoomSettingsSchema.safeParse(settings).success).toBe(false);
    expect(RoomSettingsPatchSchema.safeParse(settings).success).toBe(false);
  });

  it('does not fill in defaults in a patch', () => {
    expect(RoomSettingsPatchSchema.parse({ plantMode: true })).toEqual({ plantMode: true });
  });
});

describe('Player', () => {
  const player: Player = {
    id: 'p1',
    name: 'Sofie',
    emoji: '🦊',
    colorIndex: 0,
    isHost: true,
    connected: true,
    photosReady: false,
    photoCount: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
  };

  it('accepts a valid player and trims the name', () => {
    expect(PlayerSchema.parse({ ...player, name: ' Sofie ' })).toEqual(player);
  });

  it.each([
    { name: '   ' },
    { name: 'x'.repeat(21) },
    { emoji: 'x' },
    { colorIndex: 16 },
    { photoCount: MAX_UPLOAD_PHOTOS + 1 },
    { score: -1 },
    { streak: 1.5 },
  ])('rejects %o', (override) => {
    expect(PlayerSchema.safeParse({ ...player, ...override }).success).toBe(false);
  });
});

describe('room basics', () => {
  it('lists every phase', () => {
    expect(RoomPhaseSchema.options).toHaveLength(7);
    expect(RoomPhaseSchema.safeParse('PHOTO_SELECT').success).toBe(false);
    expect(RoomPhaseSchema.safeParse('PAUSED').success).toBe(false);
  });

  it('accepts only unambiguous 4-character room codes', () => {
    expect(RoomCodeSchema.safeParse('K7P4').success).toBe(true);
    for (const code of ['K7P', 'K7P45', 'k7p4', 'K0P4', 'KOP4', 'K1P4', 'KIP4', 'KLP4']) {
      expect(RoomCodeSchema.safeParse(code).success).toBe(false);
    }
  });

  it('exports the photo limits', () => {
    expect([MAX_PICK_PHOTOS, DEFAULT_PLAY_SET_SIZE, MIN_UPLOAD_PHOTOS, MAX_UPLOAD_PHOTOS]).toEqual([
      100, 16, 5, 30,
    ]);
  });
});
