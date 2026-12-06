import type { Player, PlayerId, RoomSnapshot } from '@foto-roulette/shared';
import type { Room, RoomPlayer } from './room.js';

function toPlayer(room: Room, player: RoomPlayer): Player {
  // Fields are listed one by one so that the token can never leak into a broadcast.
  return {
    id: player.id,
    name: player.name,
    emoji: player.emoji,
    colorIndex: player.colorIndex,
    isHost: player.id === room.hostId,
    connected: player.connection !== null,
    photosReady: player.photosReady,
    photoCount: player.photos.length,
    score: player.score,
    streak: player.streak,
    maxStreak: player.maxStreak,
  };
}

/** The room as seen by the player `recipientId`. */
export function buildSnapshot(room: Room, recipientId: PlayerId, serverTs: number): RoomSnapshot {
  const players = [...room.players.values()];
  const recipient = room.players.get(recipientId);

  return {
    serverTs,
    roomCode: room.code,
    phase: room.phase,
    settings: { ...room.settings },
    players: players.map((player) => toPlayer(room, player)),
    photoPoolSize: players.reduce((total, player) => total + player.photos.length, 0),
    you: recipient ? { playerId: recipient.id, photos: [...recipient.photos] } : null,
    // Only TV sockets get host controls (#14).
    hostControls: false,
    // Filled in by the round engine (#20).
    game: null,
    round: null,
    reveal: null,
    scoreboard: null,
    finalResults: null,
  };
}
