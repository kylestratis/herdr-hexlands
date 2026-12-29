// Reads the agent sessions from herdr's socket, and switches between them.
// herdr_hexlands/_herdr.py is the same in Python; test/cases.json holds both to it.
//
// The socket can also type into panes. Only session.snapshot and agent.focus are ever
// sent. Errors never quote a reply, because they are shown and logged.
import net from "node:net";
import { homedir } from "node:os";
import path from "node:path";

const TIMEOUT_MS = 5000;
const MAX_REPLY = 16 * 1024 * 1024;
const SHARED_FOR_MS = 1000;
const STATUSES = new Set(["blocked", "done", "working", "idle"]);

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

/** Turns herdr's snapshot into what the map reads: workspaces > tabs > agent panes. */
export function stateFrom(snapshot, home) {
  const names = new Map([
    ...snapshot.workspaces.map((w) => [w.workspace_id, w]),
    ...snapshot.tabs.map((t) => [t.tab_id, t]),
  ]);
  const named = (kind, id) => {
    const { label, number } = names.get(id) ?? {};
    return { [kind]: id, label: label || id, number: number ?? 0 };
  };
  const workspaces = new Map();
  const tabs = new Map();
  for (const pane of snapshot.panes) {
    if (!pane.agent) continue; // a plain shell
    const { workspace_id, tab_id } = pane;
    if (!workspaces.has(workspace_id)) {
      workspaces.set(workspace_id, { ...named("workspace_id", workspace_id), tabs: [] });
    }
    if (!tabs.has(tab_id)) {
      tabs.set(tab_id, { ...named("tab_id", tab_id), panes: [] });
      workspaces.get(workspace_id).tabs.push(tabs.get(tab_id));
    }
    tabs.get(tab_id).panes.push({
      pane_id: pane.pane_id,
      terminal_id: pane.terminal_id,
      agent: pane.agent,
      agent_status: STATUSES.has(pane.agent_status) ? pane.agent_status : "unknown",
      title: cleanTitle(pane.terminal_title_stripped ?? "") || pane.agent,
      cwd: displayPath(pane.cwd ?? "", home),
    });
  }
  for (const workspace of workspaces.values()) workspace.tabs.sort(byNumber);
  for (const tab of tabs.values()) {
    // Pane ids look like "w2:p12"; length first puts p5 before p12.
    tab.panes.sort((a, b) =>
      a.pane_id.length - b.pane_id.length || (a.pane_id < b.pane_id ? -1 : 1));
  }
  return { ok: true, workspaces: [...workspaces.values()].sort(byNumber) };
}

/** Sends one request to the socket and resolves to the line that answers it. */
function exchange(socketPath, request) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath);
    const fail = (message) => {
      reject(new Error(message));
      socket.destroy();
    };
    const timer = setTimeout(() => fail("herdr did not answer in time"), TIMEOUT_MS);
    const chunks = [];
    let size = 0;
    socket.on("connect", () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on("data", (chunk) => {
      const end = chunk.indexOf("\n");
      chunks.push(end < 0 ? chunk : chunk.subarray(0, end));
      size += chunk.length;
      if (size > MAX_REPLY) fail("herdr gave an unexpected reply");
      else if (end >= 0) {
        resolve(Buffer.concat(chunks).toString());
        socket.destroy();
      }
    });
    socket.on("error", ({ code }) => fail(
      code === "ENOENT" || code === "ECONNREFUSED" ? "herdr is not running" : `herdr cannot be reached (${code})`,
    ));
    socket.on("close", () => {
      clearTimeout(timer);
      reject(new Error("herdr gave an unexpected reply")); // no effect once settled
    });
  });
}

/** The herdr that runs on this computer. */
export function connectHerdr(socketPath) {
  const file = socketPath || process.env.HERDR_SOCKET_PATH || path.join(homedir(), ".config/herdr/herdr.sock");

  async function call(method, params) {
    const line = await exchange(file, { id: "herdr-hexlands", method, params });
    let result;
    try {
      ({ result } = JSON.parse(line));
    } catch {
      // reported below
    }
    if (!result) throw new Error("herdr gave an unexpected reply");
    return result;
  }

  async function read() {
    const { snapshot } = await call("session.snapshot", {});
    try {
      return stateFrom(snapshot, homedir());
    } catch {
      throw new Error("herdr gave an unexpected snapshot");
    }
  }

  let shared = null;
  return {
    /** What the map shows now. Several open maps share one call to herdr. */
    state() {
      if (!shared || Date.now() - shared.at > SHARED_FOR_MS) shared = { at: Date.now(), state: read() };
      return shared.state;
    },
    /** Switches to a session. False when the session is gone. */
    async focus(terminalId) {
      // herdr can reuse a pane id, so the terminal's pane is looked up right before.
      const { workspaces } = await read();
      const pane = workspaces.flatMap((w) => w.tabs).flatMap((t) => t.panes)
        .find((p) => p.terminal_id === terminalId);
      if (!pane) return false;
      await call("agent.focus", { target: pane.pane_id });
      return true;
    },
  };
}
