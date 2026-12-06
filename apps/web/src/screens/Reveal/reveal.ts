// Pure derivations for the reveal screen. Everything here reads the room state only.
import {
  plantBluffBonus,
  type Player,
  type PlayerId,
  type PlayerRoundResult,
  type Reveal,
  type RoomSnapshot,
} from '@foto-roulette/shared';

/** What the recipient sees on the result card. A TV, or anyone without a result, is a spectator. */
export type ViewerView =
  | { kind: 'owner'; fooled: number; guessers: number; bluff: number }
  | { kind: 'guesser'; result: PlayerRoundResult; guessed: Player | undefined }
  | { kind: 'spectator' };

export interface VoteTally {
  target: Player;
  guessers: Player[];
}

export function findPlayer(
  players: readonly Player[],
  id: PlayerId | null | undefined,
): Player | undefined {
  return id === null || id === undefined ? undefined : players.find((p) => p.id === id);
}

/** Danish genitive: "Mikkels", but "Mads'" and "Lars'" for names ending in s, x or z. */
export function possessive(name: string): string {
  return /[sxz]$/i.test(name) ? `${name}'` : `${name}s`;
}

/** Reaction time in Danish notation, e.g. 1600 ms becomes "1,6". */
export function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(1).replace('.', ',');
}

/**
 * The owner is the recipient when their `you.playerId` equals `ownerPlayerId`. The owner is not in
 * `results`, so their fooled count comes from the other guessers, and their bluff bonus from the
 * shared `plantBluffBonus` rule.
 */
export function viewerView(snapshot: RoomSnapshot, reveal: Reveal): ViewerView {
  const viewerId = snapshot.you?.playerId;
  if (viewerId === undefined) return { kind: 'spectator' };
  if (viewerId === reveal.ownerPlayerId) {
    return {
      kind: 'owner',
      // "Fooled" means they did not find the owner, which is the same notion the bluff bonus uses.
      fooled: reveal.results.filter((r) => r.outcome !== 'correct').length,
      guessers: reveal.results.length,
      bluff: plantBluffBonus(reveal),
    };
  }
  const result = reveal.results.find((r) => r.playerId === viewerId);
  if (!result) return { kind: 'spectator' };
  return {
    kind: 'guesser',
    result,
    guessed: findPlayer(snapshot.players, result.guessedPlayerId),
  };
}

/** Who guessed each player, most votes first. Players nobody guessed are left out. */
export function voteTally(
  players: readonly Player[],
  results: readonly PlayerRoundResult[],
): VoteTally[] {
  const guessersByTarget = new Map<PlayerId, Player[]>();
  for (const result of results) {
    if (result.guessedPlayerId === null) continue;
    const guesser = findPlayer(players, result.playerId);
    if (!guesser) continue;
    const list = guessersByTarget.get(result.guessedPlayerId) ?? [];
    list.push(guesser);
    guessersByTarget.set(result.guessedPlayerId, list);
  }
  const tallies: VoteTally[] = [];
  for (const [targetId, guessers] of guessersByTarget) {
    const target = findPlayer(players, targetId);
    if (target) tallies.push({ target, guessers });
  }
  const rosterOrder = (p: Player) => players.indexOf(p);
  return tallies.sort(
    (a, b) =>
      b.guessers.length - a.guessers.length || rosterOrder(a.target) - rosterOrder(b.target),
  );
}

/** Share of guessers who found the owner, in whole percent. `null` when nobody guessed. */
export function correctPercent(results: readonly PlayerRoundResult[]): number | null {
  if (results.length === 0) return null;
  const correct = results.filter((r) => r.outcome === 'correct').length;
  return Math.round((correct / results.length) * 100);
}
