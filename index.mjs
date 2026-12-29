// The map as part of a Node.js web server, in that server's own process.
// herdr_hexlands/__init__.py is the same for Python. No dependencies.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectHerdr } from "./herdr.mjs";

const PUBLIC = fileURLToPath(new URL("herdr_hexlands/public", import.meta.url));
const PAGE = readFileSync(path.join(PUBLIC, "index.html"), "utf8");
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

// Nothing from other servers, no inline script but the import map, and only pages on
// this computer may put the map in a frame.
const importMap = PAGE.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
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

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function pageWith(links) {
  if (!links.length) return PAGE;
  const anchors = links.map(([label, url]) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`);
  return PAGE.replace("<!-- links -->", () => `<nav aria-label="Pages">${anchors.join(" · ")}</nav>`);
}

function send(res, status, body = null) {
  if (body === null) return res.writeHead(status).end();
  return res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    .end(JSON.stringify(body));
}

async function sendFile(req, res, pathname) {
  const file = path.join(PUBLIC, pathname);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return send(res, 404);
  // Checked on every load, so an update shows at once.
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

/** Brings an app to the front (macOS). */
function raiseApp(name) {
  spawn("/usr/bin/open", ["-a", name], { stdio: "ignore" })
    .on("error", (error) => console.error(`Could not bring ${name} to the front: ${error.message}`));
}

/**
 * Returns the map as a request handler: `app.use("/map", hexlands())` in Express or
 * Connect, or `http.createServer(hexlands())`. It reads herdr only while a map is open,
 * and answers only this computer.
 *
 * - links: `[label, address]` of pages of your app to link to from the map
 * - terminalApp: the app to bring to the front when a session is opened (macOS only)
 * - socketPath: herdr's socket, if it is neither in HERDR_SOCKET_PATH nor in the default place
 */
export function hexlands({ links = [], terminalApp = "", socketPath = "" } = {}) {
  const herdr = connectHerdr(socketPath);
  const page = pageWith(links);

  async function answer(req, res) {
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

    if (req.method === "GET" && pathname === "/") {
      // The page's own addresses are relative, so it needs the slash after "/map".
      const [address] = (req.originalUrl ?? req.url).split("?");
      if (!address.endsWith("/")) return res.writeHead(307, { Location: `${address}/` }).end();
      return res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" }).end(page);
    }
    if (req.method === "GET" && pathname === "/api/state") {
      try {
        return send(res, 200, await herdr.state());
      } catch (error) {
        return send(res, 200, { ok: false, error: error.message, workspaces: [] });
      }
    }
    if (req.method === "POST" && pathname.startsWith("/api/focus/")) {
      // Browsers name the page that sends a POST: only this site may switch herdr.
      if (!/^https?:\/\//.test(req.headers.origin ?? "") || new URL(req.headers.origin).host !== host) {
        return send(res, 403);
      }
      try {
        if (!(await herdr.focus(pathname.slice("/api/focus/".length)))) return send(res, 404);
      } catch (error) {
        console.error(`Could not switch: ${error.message}`);
        return send(res, 502);
      }
      if (terminalApp && process.platform === "darwin") raiseApp(terminalApp);
      return send(res, 204);
    }
    if (req.method === "GET") return sendFile(req, res, pathname);
    return send(res, 405);
  }

  return (req, res) => {
    answer(req, res).catch((error) => {
      console.error(error);
      if (res.headersSent) res.destroy();
      else send(res, 500);
    });
  };
}
