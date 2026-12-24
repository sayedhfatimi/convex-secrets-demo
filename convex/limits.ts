import { RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

// #region limits
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Global: sign-ups.
  signUpBurst: {
    kind: "token bucket",
    rate: 1,
    period: 3 * SECOND,
    capacity: 10,
  },
  signUpDaily: { kind: "fixed window", rate: 1000, period: DAY, start: 0 },
  // Per person: every public mutation and action except sign-up.
  writes: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 10 },
  // Per person, then global: puts.
  putsPerPerson: { kind: "fixed window", rate: 100, period: DAY, start: 0 },
  putsDaily: { kind: "fixed window", rate: 5000, period: DAY, start: 0 },
  // Per person: new groups. Each makes a data key and records group_created;
  // deleteAll then records group_deleted. First puts sent at the same moment
  // can each take a token for the one group: at most 20 groups, not exactly.
  groupsPerPerson: { kind: "fixed window", rate: 20, period: DAY, start: 0 },
  // Per person: data-key rotations and key releases.
  rotationsPerPerson: { kind: "fixed window", rate: 20, period: DAY, start: 0 },
  releasesPerPerson: { kind: "fixed window", rate: 20, period: DAY, start: 0 },
  // Global: "Check now".
  checkNow: {
    kind: "token bucket",
    rate: 1,
    period: 10 * SECOND,
    capacity: 1,
  },
});
// #endregion
