// How often Track checks a flight: one rule for its screen, its note, Today and the pinned island.

/**
 * How often a flight's screen checks for news, and how to say it: the pattern agreed for Track
 * (README, "Freshness and caching"), the same one the data service keeps its copies by.
 *   over 12 hours away: every 12 hours · 6 to 12 hours: every 3 hours · 2 to 6 hours: every hour
 *   30 min to 2 hours: every 30 min · the last 30 min: every 10 min
 *   in the air: free positions only (every 5 min on screen)
 *   after landing: one check about 15 min later, for the belt, then none
 * One rule for the refresh and its note, so the words always match what happens.
 */
export function flightCadence(data, now = Date.now()) {
  const ph = data?.status?.phase;
  const M = 60000;
  if (data?.status?.planned || data?.status?.past || ph === "cancelled") return { ms: 0, text: null };
  if (ph === "air") return { ms: 5 * M, text: "every 5 min, from free live positions" };
  if (ph === "landed") {
    const belt = Date.parse(data.arrival?.actual || data.arrival?.revised || data.arrival?.sched || 0) + 15 * M - now;
    return belt > 0 ? { ms: Math.max(M, belt), text: "once more about 15 min after landing, for the belt" } : { ms: 0, text: null };
  }
  const dep = Date.parse(data?.departure?.revised || data?.departure?.sched || 0);
  const until = dep ? dep - now : Infinity;
  // Never sleep past the next step: a 12-hour wait that would end 3 hours before take-off is cut short
  const step = (ms, next, text) => ({ ms: Math.max(M, Math.min(ms, until - next)), text });
  if (until > 12 * 60 * M) return step(12 * 60 * M, 12 * 60 * M, "every 12 hours while it's over 12 hours away");
  if (until > 6 * 60 * M) return step(3 * 60 * M, 6 * 60 * M, "every 3 hours while it's 6 to 12 hours away");
  if (until > 2 * 60 * M) return step(60 * M, 2 * 60 * M, "every hour while it's 2 to 6 hours away");
  if (until > 30 * M) return step(30 * M, 30 * M, "every 30 min in the last 2 hours");
  return { ms: 10 * M, text: "every 10 min in the last half hour" };
}
