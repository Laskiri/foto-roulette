import type { Player, PlayerId, Reveal } from '@foto-roulette/shared';

/** One player that received guesses in a round, with the players who guessed them. */
export interface VoteRow {
  candidate: Player;
  /** True for the real owner of the photo. */
  isOwner: boolean;
  votes: number;
  /** Share of all votes cast, 0–100. */
  percent: number;
  /** Votes relative to the most voted candidate, 0–100. Sets the bar length. */
  barPercent: number;
  voters: Player[];
}

export interface VoteTally {
  rows: VoteRow[];
  /** Players who did not guess in time. */
  timeouts: number;
}

/**
 * Who guessed whom. The owner comes first, then the rest by votes, and ties keep the room's order.
 * Guesses for players that are not in the roster are ignored.
 */
export function tallyVotes(reveal: Reveal, players: readonly Player[]): VoteTally {
  const byId = new Map<PlayerId, Player>(players.map((player) => [player.id, player]));
  const votersFor = new Map<PlayerId, Player[]>();
  let timeouts = 0;
  let cast = 0;
  for (const result of reveal.results) {
    if (result.guessedPlayerId === null) {
      timeouts += 1;
      continue;
    }
    const voter = byId.get(result.playerId);
    const candidate = byId.get(result.guessedPlayerId);
    if (!voter || !candidate) continue;
    cast += 1;
    const voters = votersFor.get(candidate.id) ?? [];
    voters.push(voter);
    votersFor.set(candidate.id, voters);
  }

  const candidateIds = new Set<PlayerId>(votersFor.keys());
  if (byId.has(reveal.ownerPlayerId)) candidateIds.add(reveal.ownerPlayerId);
  const order = new Map(players.map((player, index) => [player.id, index]));
  const rows: VoteRow[] = [...candidateIds]
    .flatMap((id) => {
      const candidate = byId.get(id);
      if (!candidate) return [];
      const voters = votersFor.get(id) ?? [];
      return [{ candidate, isOwner: id === reveal.ownerPlayerId, voters }];
    })
    .sort(
      (a, b) =>
        Number(b.isOwner) - Number(a.isOwner) ||
        b.voters.length - a.voters.length ||
        (order.get(a.candidate.id) ?? 0) - (order.get(b.candidate.id) ?? 0),
    )
    .map(({ candidate, isOwner, voters }) => ({
      candidate,
      isOwner,
      votes: voters.length,
      percent: cast === 0 ? 0 : Math.round((voters.length / cast) * 100),
      barPercent: 0,
      voters,
    }));

  const most = Math.max(0, ...rows.map((row) => row.votes));
  for (const row of rows) {
    row.barPercent = most === 0 ? 0 : (row.votes / most) * 100;
  }
  return { rows, timeouts };
}
