// Turns herdr's snapshot into the state the map reads: workspaces > tabs > agent panes.

// Agents animate a spinner in the terminal title, and some put a logo before it.
const isDecoration = (word) => word === "π" || !/[\p{L}\p{N}]/u.test(word);

/** The title without spinner frames, icon-font glyphs and control characters. */
export function cleanTitle(raw) {
  const words = raw.replace(/[\p{C}\u2800-\u28ff]/gu, " ").split(/\s+/).filter(Boolean);
  const start = words.findIndex((word) => !isDecoration(word));
  return start < 0 ? "" : words.slice(start).join(" ");
}

function displayPath(cwd, home) {
  const inHome = cwd === home || cwd.startsWith(`${home}/`) || cwd.startsWith(`${home}\\`);
  return inHome ? `~${cwd.slice(home.length)}` : cwd;
}

const byNumber = (a, b) => a.number - b.number;

export function stateFrom(snapshot, home) {
  const tabs = new Map(snapshot.tabs.map((t) => [t.tab_id, t]));
  const spaces = new Map(snapshot.workspaces.map((w) => [w.workspace_id, w]));
  const workspaces = new Map();
  for (const pane of snapshot.panes) {
    if (!pane.agent) continue; // a plain shell
    const { workspace_id, tab_id } = pane;
    if (!workspaces.has(workspace_id)) {
      const { label, number } = spaces.get(workspace_id) ?? {};
      workspaces.set(workspace_id, {
        workspace_id, label: label || workspace_id, number: number ?? 0, tabs: new Map(),
      });
    }
    const workspace = workspaces.get(workspace_id);
    if (!workspace.tabs.has(tab_id)) {
      const { label, number } = tabs.get(tab_id) ?? {};
      workspace.tabs.set(tab_id, { tab_id, label: label || tab_id, number: number ?? 0, panes: [] });
    }
    workspace.tabs.get(tab_id).panes.push({
      pane_id: pane.pane_id,
      terminal_id: pane.terminal_id,
      agent: pane.agent,
      agent_status: pane.agent_status,
      title: cleanTitle(pane.terminal_title_stripped ?? "") || pane.agent,
      cwd: displayPath(pane.cwd ?? "", home),
    });
  }
  return {
    ok: true,
    workspaces: [...workspaces.values()].sort(byNumber).map((w) => ({
      ...w,
      tabs: [...w.tabs.values()].sort(byNumber).map((t) => ({
        ...t,
        // Pane ids look like "w2:p12"; length first puts p5 before p12.
        panes: t.panes.sort((a, b) =>
          a.pane_id.length - b.pane_id.length || (a.pane_id < b.pane_id ? -1 : 1)),
      })),
    })),
  };
}
