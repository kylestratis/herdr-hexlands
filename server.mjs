// The herdr plugin: runs the map as a program of its own and opens it in the browser.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { hexlands } from "./index.mjs";

const NAME = "herdr-hexlands";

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

function openBrowser(url) {
  if (!config.openBrowser) return;
  const [command, ...args] = {
    darwin: ["open", url],
    win32: ["cmd", "/c", "start", "", url],
  }[process.platform] ?? ["xdg-open", url];
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", (error) => console.error(`Could not run ${command}: ${error.message}`));
  child.unref();
}

const map = hexlands({ terminalApp: config.terminalApp });
const server = http.createServer((req, res) => {
  res.setHeader("Server", NAME); // a second start recognizes the first by it
  map(req, res);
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
