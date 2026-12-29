// Serves the map and connects it to herdr through herdr's CLI. No dependencies.
//
// The CLI can also type into panes. This server only ever runs `api snapshot` and
// `agent focus`.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stateFrom } from "./snapshot.mjs";

const NAME = "herdr-hexlands";
const PUBLIC = fileURLToPath(new URL("herdr_hexlands/public", import.meta.url));
const HERDR = process.env.HERDR_BIN_PATH || "herdr";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function readConfig() {
  const defaults = { port: 4779, openBrowser: true, terminalApp: "" };
  const dir = process.env.HERDR_PLUGIN_CONFIG_DIR;
  if (!dir) return defaults;
  const file = path.join(dir, "config.json");
  try {
    return { ...defaults, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch (error) {
    if (error.code === "ENOENT") return defaults;
    console.error(`Cannot read ${file}: ${error.message}`);
    process.exit(1);
  }
}

const config = readConfig();

// --- herdr ---

/** Runs herdr and returns its reply. Error messages never quote the reply. */
function herdr(...args) {
  return new Promise((resolve, reject) => {
    execFile(HERDR, args, { maxBuffer: 16 * 1024 * 1024, timeout: 5000 }, (error, stdout) => {
      let reply = null;
      try {
        reply = JSON.parse(stdout);
      } catch {
        // reported below
      }
      if (error?.code === "ENOENT") reject(new Error("the herdr command was not found"));
      else if (error?.killed) reject(new Error("herdr did not answer in time"));
      else if (reply?.error?.code === "server_not_running") reject(new Error("herdr is not running"));
      else if (error || !reply?.result) reject(new Error("herdr gave an unexpected reply"));
      else resolve(reply.result);
    });
  });
}

async function readState() {
  const { snapshot } = await herdr("api", "snapshot");
  try {
    return stateFrom(snapshot, homedir());
  } catch {
    throw new Error("herdr gave an unexpected snapshot");
  }
}

// Several open pages share one call to herdr.
const SHARED_FOR_MS = 1000;
let shared = null;

function sharedState() {
  if (!shared || Date.now() - shared.at > SHARED_FOR_MS) {
    shared = { at: Date.now(), state: readState() };
  }
  return shared.state;
}

/** Switches herdr to a session. False when the session is gone. */
async function focus(terminalId) {
  // herdr can reuse a pane id, so the terminal's pane is looked up right before.
  const { workspaces } = await readState();
  const pane = workspaces.flatMap((w) => w.tabs).flatMap((t) => t.panes)
    .find((p) => p.terminal_id === terminalId);
  if (!pane) return false;
  await herdr("agent", "focus", pane.pane_id);
  return true;
}

// --- desktop ---

function launch(command, args) {
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", (error) => console.error(`Could not run ${command}: ${error.message}`));
  child.unref();
}

function openBrowser(url) {
  if (!config.openBrowser) return;
  if (process.platform === "darwin") launch("open", [url]);
  else if (process.platform === "win32") launch("cmd", ["/c", "start", "", url]);
  else launch("xdg-open", [url]);
}

function raiseTerminal() {
  if (config.terminalApp && process.platform === "darwin") launch("open", ["-a", config.terminalApp]);
}

// --- http ---

// Nothing from other servers, no inline script but the import map, and only pages on
// this computer may put the map in a frame.
const importMap = readFileSync(path.join(PUBLIC, "index.html"), "utf8")
  .match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
const POLICY = [
  "default-src 'none'",
  `script-src 'self' 'sha256-${createHash("sha256").update(importMap).digest("base64")}'`,
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self' blob: data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors http://localhost:* http://127.0.0.1:*",
].join("; ");

function send(res, status, body = null) {
  if (body === null) return res.writeHead(status).end();
  return res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    .end(JSON.stringify(body));
}

async function sendFile(req, res, pathname) {
  const file = path.join(PUBLIC, pathname === "/" ? "index.html" : pathname);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return send(res, 404);
  // Checked on every load, so an update of the plugin shows at once.
  const etag = `"${info.size}-${info.mtimeMs}"`;
  const headers = { ETag: etag, "Cache-Control": "no-cache" };
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, headers).end();
  res.writeHead(200, {
    ...headers,
    "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream",
    "Content-Length": info.size,
  });
  return createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

async function answer(req, res) {
  res.setHeader("Server", NAME);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", POLICY);

  // Another site can point its own name at this computer; its Host gives it away.
  const host = req.headers.host ?? "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return send(res, 403);

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return send(res, 400);
  }

  if (req.method === "GET" && pathname === "/api/state") {
    try {
      return send(res, 200, await sharedState());
    } catch (error) {
      return send(res, 200, { ok: false, error: error.message, workspaces: [] });
    }
  }
  if (req.method === "POST" && pathname.startsWith("/api/focus/")) {
    // Browsers name the page that sends a POST: only the map itself may switch herdr.
    if (req.headers.origin !== `http://${host}`) return send(res, 403);
    try {
      if (!(await focus(pathname.slice("/api/focus/".length)))) return send(res, 404);
    } catch (error) {
      console.error(`Could not switch: ${error.message}`);
      return send(res, 502);
    }
    raiseTerminal();
    return send(res, 204);
  }
  if (req.method === "GET") return sendFile(req, res, pathname);
  return send(res, 405);
}

const server = http.createServer((req, res) => {
  answer(req, res).catch((error) => {
    console.error(error);
    if (res.headersSent) res.destroy();
    else send(res, 500);
  });
});

server.on("error", async (error) => {
  const url = `http://localhost:${config.port}`;
  if (error.code === "EADDRINUSE") {
    const other = await fetch(`http://127.0.0.1:${config.port}`).catch(() => null);
    if (other?.headers.get("server") === NAME) {
      console.log(`The map is already running at ${url}`);
      openBrowser(url);
      return;
    }
    console.error(`Port ${config.port} is taken by another program. Set "port" in config.json.`);
  } else {
    console.error(`Could not start: ${error.message}`);
  }
  process.exitCode = 1;
});

server.listen(config.port, "127.0.0.1", () => {
  const url = `http://localhost:${server.address().port}`;
  console.log(`The map is at ${url}\nClose this pane to stop it.`);
  openBrowser(url);
});
