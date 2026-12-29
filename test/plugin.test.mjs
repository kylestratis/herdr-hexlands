// The herdr plugin's own server. index.test.mjs tests the map it serves.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { fakeHerdr } from "./fake-herdr.mjs";

const SERVER = fileURLToPath(new URL("../server.mjs", import.meta.url));
const herdr = await fakeHerdr({ workspaces: [], tabs: [], panes: [] });
const dir = mkdtempSync(path.join(tmpdir(), "hexlands-"));
const running = [];

function start(config) {
  const configDir = mkdtempSync(path.join(dir, "config-"));
  const text = typeof config === "string" ? config : JSON.stringify({ port: 0, openBrowser: false, ...config });
  writeFileSync(path.join(configDir, "config.json"), text);
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, HERDR_SOCKET_PATH: herdr.path, HERDR_PLUGIN_CONFIG_DIR: configDir },
  });
  running.push(child);
  return child;
}

async function endOf(child) {
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => { output += d; });
  const [code] = await once(child, "close");
  return { code, output };
}

after(() => {
  for (const child of running) child.kill();
  rmSync(dir, { recursive: true });
  herdr.close();
});

test("it serves the herdr it was started in; a second start finds the first", async () => {
  const [text] = await once(start({}).stdout, "data");
  const [, port] = String(text).match(/http:\/\/localhost:(\d+)/);
  const state = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
  assert.deepEqual(state, { ok: true, workspaces: [] });

  const second = await endOf(start({ port: Number(port) }));
  assert.equal(second.code, 0);
  assert.match(second.output, /already running/);
});

test("a port taken by something else is an error", async () => {
  const other = http.createServer((_, res) => res.end()).listen(0, "127.0.0.1");
  await once(other, "listening");
  const blocked = await endOf(start({ port: other.address().port }));
  other.close();
  assert.equal(blocked.code, 1);
  assert.match(blocked.output, /taken by another program/);
});

test("a broken config file is named", async () => {
  const { code, output } = await endOf(start("{"));
  assert.equal(code, 1);
  assert.match(output, /Cannot read .*config\.json/);
});
