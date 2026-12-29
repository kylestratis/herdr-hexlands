// The scene's data source: polls the server, which reads herdr.
import { stateOf } from "./status.mjs";

const STATE_URL = new URL("../api/state", import.meta.url);

// Guards the scene against incomplete responses: without this, a workspace with
// no tabs would take down the whole reconcile.
export function normalizeState(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, workspaces: [] };
  const workspaces = (Array.isArray(raw.workspaces) ? raw.workspaces : [])
    .filter((w) => w && typeof w.workspace_id === "string")
    .map((w) => ({
      ...w,
      tabs: (Array.isArray(w.tabs) ? w.tabs : [])
        .filter((t) => t && typeof t.tab_id === "string")
        .map((t) => ({
          ...t,
          panes: (Array.isArray(t.panes) ? t.panes : [])
            .filter((p) => p && typeof p.pane_id === "string")
            .map((p) => ({ ...p, agent_status: stateOf(p.agent_status) })),
        })),
    }));
  return { ...raw, ok: raw.ok === true, workspaces };
}

export function startPolling({ onState, onError, intervalMs = 2000 }) {
  async function loop() {
    let state;
    try {
      const res = await fetch(STATE_URL);
      if (!res.ok) {
        throw new Error(
          `the map's server answered with status ${res.status}`,
        );
      }
      state = await res.json();
      if (state?.ok !== true) {
        throw new Error(state?.error || "could not query herdr");
      }
    } catch (e) {
      onError(e);
      setTimeout(loop, intervalMs);
      return;
    }

    try {
      onState(normalizeState(state));
      onError(null);
    } catch (e) {
      onError(
        new Error(
          `failed to refresh the camp: ${e?.message || String(e)}`,
        ),
      );
    }
    setTimeout(loop, intervalMs);
  }
  loop();
}
