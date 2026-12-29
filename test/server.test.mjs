import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { cleanTitle, stateFrom } from "../snapshot.mjs";

const SERVER = fileURLToPath(new URL("../server.mjs", import.meta.url));
const FAKE = fileURLToPath(new URL("../tools/fake-herdr.mjs", import.meta.url));

const pane = (workspace, tab, id, more = {}) => ({
  workspace_id: `w${workspace}`, tab_id: `w${workspace}:t${tab}`, pane_id: `w${workspace}:p${id}`,
  terminal_id: `term_${workspace}_${id}`, agent: "claude", agent_status: "idle",
  terminal_title_stripped: "a title", cwd: "/home/me/code", ...more,
});
const SNAPSHOT = {
  workspaces: [{ workspace_id: "w2", label: "second", number: 2 }, { workspace_id: "w1", label: "first", number: 1 }],
  tabs: [{ tab_id: "w1:t1", label: "main", number: 1 }, { tab_id: "w2:t1", label: "other", number: 1 }],
  panes: [
    pane(2, 1, 1),
    pane(1, 1, 12, { agent_status: "blocked" }),
    pane(1, 1, 2),
    pane(1, 1, 3, { agent: null }),
  ],
};

const dir = mkdtempSync(path.join(tmpdir(), "hexlands-"));
const running = [];

function start({ config = {}, herdr = FAKE } = {}) {
  const configDir = mkdtempSync(path.join(dir, "config-"));
  const text = typeof config === "string" ? config : JSON.stringify({ port: 0, openBrowser: false, ...config });
  writeFileSync(path.join(configDir, "config.json"), text);
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, FAKE_HERDR: dir, HERDR_BIN_PATH: herdr, HERDR_PLUGIN_CONFIG_DIR: configDir },
  });
  running.push(child);
  return child;
}

async function urlOf(child) {
  const [text] = await once(child.stdout, "data");
  return String(text).match(/http:\S+/)[0].replace("localhost", "127.0.0.1");
}

async function endOf(child) {
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => { output += d; });
  const [code] = await once(child, "close");
  return { code, output };
}

// Unlike fetch, sends the Host and the path exactly as given.
function request(url, { method = "GET", path: target = "/", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    http.request(url, { method, path: target, headers }, (res) => {
      let body = "";
      res.on("data", (d) => { body += d; }).on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", reject).end();
  });
}

const calls = () => readFileSync(path.join(dir, "calls.log"), "utf8").split("\n").filter(Boolean);
const reply = (text) => writeFileSync(path.join(dir, "snapshot.json"), text);
const focus = (terminal, headers = { Origin: url }) =>
  fetch(`${url}/api/focus/${terminal}`, { method: "POST", headers });

let url;
before(async () => { url = await urlOf(start()); });
beforeEach(() => {
  writeFileSync(path.join(dir, "calls.log"), "");
  reply(JSON.stringify({ id: "x", result: { snapshot: SNAPSHOT } }));
});
after(() => {
  for (const child of running) child.kill();
  rmSync(dir, { recursive: true });
});

test("agent panes are nested by workspace and tab, in herdr's order", () => {
  const { workspaces } = stateFrom(SNAPSHOT, "/home/me");
  const shape = workspaces.map((w) => [w.label, w.tabs.map((t) => [t.label, t.panes.map((p) => p.pane_id)])]);
  assert.deepEqual(shape, [["first", [["main", ["w1:p2", "w1:p12"]]]], ["second", [["other", ["w2:p1"]]]]]);
  assert.deepEqual(workspaces[0].tabs[0].panes[1], {
    pane_id: "w1:p12", terminal_id: "term_1_12", agent: "claude", agent_status: "blocked",
    title: "a title", cwd: "~/code",
  });
});

test("a pane whose tab and workspace herdr does not list is still shown", () => {
  const [workspace] = stateFrom({ workspaces: [], tabs: [], panes: [pane(9, 1, 1)] }, "/home/me").workspaces;
  assert.deepEqual([workspace.label, workspace.tabs[0].label, workspace.tabs[0].panes.length], ["w9", "w9:t1", 1]);
});

test("titles lose their spinners and logos, and only at the start", () => {
  for (const [raw, clean] of [
    ["⠋ Fix the build", "Fix the build"], ["✳ Fix - it", "Fix - it"], ["π > Plan", "Plan"],
    ["\u{f0e7} Été\u0007 now", "Été now"], ["⠙", ""], ["", ""],
  ]) assert.equal(cleanTitle(raw), clean);
});

test("pages opened together share one call to herdr", async () => {
  const states = await Promise.all([1, 2, 3].map(async () => (await fetch(`${url}/api/state`)).json()));
  assert.ok(states.every((s) => s.ok && s.workspaces.length === 2));
  assert.deepEqual(calls(), ["api snapshot"]);
});

test("switching finds the session's current pane and focuses only that", async () => {
  assert.equal((await focus("term_1_12")).status, 204);
  assert.deepEqual(calls(), ["api snapshot", "agent focus w1:p12"]);
});

test("a session that is gone, or that herdr refuses, is reported", async () => {
  assert.equal((await focus("term_gone")).status, 404);
  assert.deepEqual(calls(), ["api snapshot"]);
  const refused = await focus("term_1_2");
  assert.deepEqual([refused.status, await refused.text()], [502, ""]);
});

test("other sites cannot switch herdr or read the sessions", async () => {
  assert.equal((await focus("term_1_12", { Origin: "http://evil.example" })).status, 403);
  assert.equal((await focus("term_1_12", {})).status, 403);
  for (const target of ["/", "/api/state"]) {
    assert.equal((await request(url, { path: target, headers: { Host: "evil.example" } })).status, 403);
  }
  assert.deepEqual(calls(), []);
});

test("only the files of the map are served", async () => {
  for (const target of ["/../server.mjs", "/%2e%2e%2fserver.mjs", "/..%5cserver.mjs", "/js", "/nope"]) {
    assert.equal((await request(url, { path: target })).status, 404, target);
  }
  assert.equal((await request(url, { path: "/%" })).status, 400);
  assert.equal((await request(url, { path: "/%00" })).status, 404);
});

test("an unchanged file is not sent again", async () => {
  const first = await fetch(`${url}/models/Knight.glb`);
  assert.equal(first.status, 200);
  await first.arrayBuffer();
  const headers = { "If-None-Match": first.headers.get("etag") };
  assert.equal((await request(url, { path: "/models/Knight.glb", headers })).status, 304);
});

test("problems with herdr are explained without quoting its reply", async () => {
  const explain = async (options, text) => {
    if (text) reply(text);
    const own = await urlOf(start(options));
    const state = await (await fetch(`${own}/api/state`)).json();
    assert.deepEqual([state.ok, state.workspaces], [false, []]);
    return state.error;
  };
  assert.equal(await explain({ herdr: path.join(dir, "missing") }), "the herdr command was not found");
  assert.equal(await explain({}, '{"error":{"code":"server_not_running"}}'), "herdr is not running");
  assert.equal(await explain({}, "private text"), "herdr gave an unexpected reply");
  assert.equal(await explain({}, '{"result":{"snapshot":{}}}'), "herdr gave an unexpected snapshot");
});

test("a second start finds the first; a port taken by something else is an error", async () => {
  const port = Number(new URL(url).port);
  const second = await endOf(start({ config: { port } }));
  assert.equal(second.code, 0);
  assert.match(second.output, /already running/);

  const other = http.createServer((_, res) => res.end()).listen(0, "127.0.0.1");
  await once(other, "listening");
  const blocked = await endOf(start({ config: { port: other.address().port } }));
  other.close();
  assert.equal(blocked.code, 1);
  assert.match(blocked.output, /taken by another program/);
});

test("a broken config file is named", async () => {
  const { code, output } = await endOf(start({ config: "{" }));
  assert.equal(code, 1);
  assert.match(output, /Cannot read .*config\.json/);
});
