// Sliding-window limits on room creation and join attempts, held in memory.
import { systemClock, type Clock } from './clock.js';
import { RoomError } from './errors.js';

/** At most `max` attempts within any `windowMs`. */
export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export interface RateLimits {
  /** `create_room` per client IP. */
  createPerIp: RateLimitRule;
  /** Every `join_room` per client IP, successful or not. */
  joinPerIp: RateLimitRule;
  /** Joins with an unknown or malformed room code per client IP, to stop code guessing. */
  failedJoinPerIp: RateLimitRule;
  /** `create_room` and `join_room` together on one socket. */
  attemptsPerConnection: RateLimitRule;
}

const MINUTE_MS = 60_000;

export const DEFAULT_RATE_LIMITS: RateLimits = {
  createPerIp: { max: 5, windowMs: 10 * MINUTE_MS },
  joinPerIp: { max: 60, windowMs: MINUTE_MS },
  failedJoinPerIp: { max: 20, windowMs: 5 * MINUTE_MS },
  attemptsPerConnection: { max: 10, windowMs: MINUTE_MS },
};

const DEFAULT_PRUNE_INTERVAL_MS = MINUTE_MS;
const DEFAULT_MAX_KEYS = 10_000;

export interface RateLimiterOptions {
  /** Overrides single rules of `DEFAULT_RATE_LIMITS`. */
  limits?: Partial<RateLimits>;
  clock?: Clock;
  /** How often keys without recent attempts are forgotten. */
  pruneIntervalMs?: number;
  /**
   * The most addresses tracked per limit. At capacity the address that was seen longest ago is
   * forgotten, so a flood of distinct addresses cannot grow memory before the windows expire.
   */
  maxKeys?: number;
}

/**
 * The limits of one socket. Each method runs `attempt` if the limits allow it, and otherwise throws
 * a `rate_limited` `RoomError` without running it. Rejected attempts do not count, so a client that
 * keeps retrying still gets through once the window has passed.
 */
export interface AttemptLimits {
  create<T>(attempt: () => T): T;
  /** An attempt that throws `room_not_found` also counts as a failed join. */
  join<T>(attempt: () => T): T;
  /** Counts a `join_room` whose room code is malformed, which never reaches a room. */
  invalidCode(): void;
}

/** The timestamps of the recent attempts under one rule. Never holds more than `rule.max`. */
class SlidingWindow {
  private hits: number[] = [];

  constructor(private readonly rule: RateLimitRule) {}

  isFull(now: number): boolean {
    this.expire(now);
    return this.hits.length >= this.rule.max;
  }

  isEmpty(now: number): boolean {
    this.expire(now);
    return this.hits.length === 0;
  }

  record(now: number): void {
    this.hits.push(now);
  }

  private expire(now: number): void {
    this.hits = this.hits.filter((at) => at > now - this.rule.windowMs);
  }
}

/** One sliding window per key. */
class KeyedWindows {
  private readonly windows = new Map<string, SlidingWindow>();

  constructor(
    private readonly rule: RateLimitRule,
    private readonly maxKeys: number,
  ) {}

  get size(): number {
    return this.windows.size;
  }

  isFull(key: string, now: number): boolean {
    if (this.rule.max <= 0) return true;
    return this.windows.get(key)?.isFull(now) ?? false;
  }

  record(key: string, now: number): void {
    let window = this.windows.get(key);
    if (window) {
      // Re-insert so the Map's iteration order is least recently used first.
      this.windows.delete(key);
    } else {
      window = new SlidingWindow(this.rule);
      if (this.windows.size >= this.maxKeys) {
        const oldest = this.windows.keys().next();
        if (!oldest.done) this.windows.delete(oldest.value);
      }
    }
    this.windows.set(key, window);
    window.record(now);
  }

  prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.isEmpty(now)) this.windows.delete(key);
    }
  }
}

/** Owns the per-IP counters of a server and the timer that prunes them. */
export class RateLimiter {
  private readonly limits: RateLimits;
  private readonly clock: Clock;
  private readonly pruneIntervalMs: number;
  private readonly creates: KeyedWindows;
  private readonly joins: KeyedWindows;
  private readonly failedJoins: KeyedWindows;
  private cancelPrune: () => void = () => {};

  constructor({
    limits,
    clock = systemClock,
    pruneIntervalMs = DEFAULT_PRUNE_INTERVAL_MS,
    maxKeys = DEFAULT_MAX_KEYS,
  }: RateLimiterOptions = {}) {
    this.limits = { ...DEFAULT_RATE_LIMITS, ...limits };
    this.clock = clock;
    this.pruneIntervalMs = pruneIntervalMs;
    this.creates = new KeyedWindows(this.limits.createPerIp, maxKeys);
    this.joins = new KeyedWindows(this.limits.joinPerIp, maxKeys);
    this.failedJoins = new KeyedWindows(this.limits.failedJoinPerIp, maxKeys);
    this.schedulePrune();
  }

  /** The number of per-IP counters held in memory. */
  get trackedKeys(): number {
    return this.creates.size + this.joins.size + this.failedJoins.size;
  }

  /** The limits for a new socket from `ip`. */
  forConnection(ip: string): AttemptLimits {
    const connection = new SlidingWindow(this.limits.attemptsPerConnection);

    /** Counts one attempt against the socket and `perIp`, if both and `blocked` allow it. */
    const admit = (perIp: KeyedWindows, blocked = false) => {
      const now = this.clock.now();
      if (blocked || connection.isFull(now) || perIp.isFull(ip, now)) {
        throw new RoomError('rate_limited', 'Too many attempts, try again later');
      }
      connection.record(now);
      perIp.record(ip, now);
    };
    const admitJoin = () => admit(this.joins, this.failedJoins.isFull(ip, this.clock.now()));
    const recordFailedJoin = () => this.failedJoins.record(ip, this.clock.now());

    return {
      create: (attempt) => {
        admit(this.creates);
        return attempt();
      },
      join: (attempt) => {
        admitJoin();
        try {
          return attempt();
        } catch (error) {
          if (error instanceof RoomError && error.code === 'room_not_found') recordFailedJoin();
          throw error;
        }
      },
      invalidCode: () => {
        admitJoin();
        recordFailedJoin();
      },
    };
  }

  /** Cancels the prune timer. */
  close(): void {
    this.cancelPrune();
    this.cancelPrune = () => {};
  }

  private schedulePrune(): void {
    this.cancelPrune = this.clock.schedule(() => {
      const now = this.clock.now();
      for (const windows of [this.creates, this.joins, this.failedJoins]) windows.prune(now);
      this.schedulePrune();
    }, this.pruneIntervalMs);
  }
}
