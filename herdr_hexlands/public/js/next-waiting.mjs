// Picks the next session that waits for attention. Shared by the list and the map.

/**
 * `statuses` lists the waiting statuses, most urgent first. Each session is
 * offered once until all have been visited; one whose status changed since its
 * visit counts as new, so a fresh `blocked` session always comes next.
 */
export function createWaitingCycle(statuses) {
  const visited = new Map(); // session id -> status at the visit

  function observe(sessions) {
    const current = new Map(sessions.map((s) => [s.id, s.status]));
    for (const [id, status] of visited) {
      if (current.get(id) !== status) visited.delete(id);
    }
  }

  function next(sessions) {
    observe(sessions);
    const waiting = statuses.flatMap((status) => sessions.filter((s) => s.status === status));
    if (!waiting.length) return null;
    let pick = waiting.find((s) => !visited.has(s.id));
    if (!pick) {
      visited.clear();
      pick = waiting[0];
    }
    visited.set(pick.id, pick.status);
    return pick.id;
  }

  return { observe, next };
}
