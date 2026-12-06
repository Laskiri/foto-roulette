// Builders for the round shapes (`CurrentRound`, `round_prepare`, `round_active`). Each defaults to
// a valid value, takes overrides, and parses the result with the shared schema, so a fixture that
// drifts from the contract fails at the call site.
import {
  CurrentRoundSchema,
  RoundActiveEventSchema,
  RoundPrepareEventSchema,
  type CurrentRound,
  type RoundActiveEvent,
  type RoundPrepareEvent,
} from '@foto-roulette/shared';

export const MOCK_ROUND_TOKEN = 'mock-round-token-0007';

/** A round snapshot in ROUND_PREPARE: no timers yet, nobody has guessed, and the photo is not the viewer's. */
export function makeCurrentRound(overrides: Partial<CurrentRound> = {}): CurrentRound {
  return CurrentRoundSchema.parse({
    roundToken: MOCK_ROUND_TOKEN,
    roundStartTs: null,
    roundEndTs: null,
    guessedPlayerIds: [],
    eligibleCount: 5,
    yourGuess: null,
    youOwnPhoto: false,
    ...overrides,
  });
}

/** The `round_prepare` event that enters ROUND_PREPARE for round 7 of 15. */
export function makeRoundPrepareEvent(
  overrides: Partial<RoundPrepareEvent> = {},
): RoundPrepareEvent {
  return RoundPrepareEventSchema.parse({
    type: 'round_prepare',
    roundNumber: 7,
    roundCount: 15,
    roundToken: MOCK_ROUND_TOKEN,
    youOwnPhoto: false,
    ...overrides,
  });
}

/** The `round_active` event that starts the answer timer of round 7 of 15. */
export function makeRoundActiveEvent(overrides: Partial<RoundActiveEvent> = {}): RoundActiveEvent {
  return RoundActiveEventSchema.parse({
    type: 'round_active',
    roundToken: MOCK_ROUND_TOKEN,
    roundStartTs: 1_800_000_000_000,
    roundEndTs: 1_800_000_005_000,
    eligibleCount: 0,
    youOwnPhoto: false,
    ...overrides,
  });
}
