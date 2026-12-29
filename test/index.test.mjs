// The map mounted in another Node.js server. test_app.py tests the same in Python.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import http from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { cleanTitle, stateFrom } from "../herdr.mjs";
import { hexlands } from "../index.mjs";
import { fakeHerdr } from "./fake-herdr.mjs";

const CASES = JSON.parse(readFileSync(new URL("cases.json", import.meta.url), "utf8"));

/** Mounts a handler below /some/map the way Express does. */
async function mount(handler) {
  const server = http.createServer((req, res) => {
    req.originalUrl = req.url;
    req.url = req.url.slice("/some/map".length);
    if (!req.url.startsWith("/")) req.url = `/${req.url}`;
    handler(req, res);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

const servers = [];
let herdr;
let origin;
let map;
before(async () => { herdr = await fakeHerdr(CASES.snapshot, "w1:p2"); });
beforeEach(async () => {
  Object.assign(herdr, { calls: [], reply: null });
  origin = await mount(hexlands({ socketPath: herdr.path, links: [["Home <1>", "/?a=1&b=2"]] }));
  map = `${origin}/some/map`;
});
after(() => {
  for (const server of servers) server.close();
  herdr.close();
});

// Unlike fetch, sends the Host and the path exactly as given.
function request(target, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    http.request(origin, { method, path: `/some/map${target}`, headers }, (res) => {
      res.resume().on("end", () => resolve(res.statusCode));
    }).on("error", reject).end();
  });
}
const focus = (terminal, headers = { Origin: origin }) =>
  fetch(`${map}/api/focus/${terminal}`, { method: "POST", headers });

test("herdr's snapshot becomes the state of the shared cases", () => {
  assert.deepEqual(stateFrom(CASES.snapshot, CASES.home), CASES.state);
  for (const [raw, clean] of CASES.titles) assert.equal(cleanTitle(raw), clean);
});

test("the page and all it names load below the mount", async () => {
  const page = await fetch(map);
  assert.equal(page.url, `${map}/`); // the slash that relative addresses need
  const html = await page.text();
  assert.ok(html.includes('<a href="/?a=1&#38;b=2">Home &#60;1&#62;</a>'));
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.\w+)"/g)].map((m) => m[1]);
  assert.ok(assets.includes("js/main.mjs"));
  for (const asset of assets) assert.equal(await request(`/${asset}`), 200, asset);
});

test("herdr is read only for an open map, and maps opened together share the call", async () => {
  await fetch(map);
  assert.deepEqual(herdr.calls, []);
  const states = await Promise.all([1, 2, 3].map(async () => (await fetch(`${map}/api/state`)).json()));
  assert.ok(states.every((s) => s.ok && s.workspaces.length === 3));
  assert.deepEqual(herdr.calls, ["session.snapshot"]);
});

test("switching finds the session's current pane and focuses only that", async () => {
  assert.equal((await focus("c")).status, 204);
  assert.deepEqual(herdr.calls, ["session.snapshot", "agent.focus w1:p12"]);
});

test("a session that is gone, or that herdr refuses, is reported", async () => {
  assert.equal((await focus("gone")).status, 404);
  assert.deepEqual(herdr.calls, ["session.snapshot"]);
  assert.equal((await focus("d")).status, 502);
});

test("other sites cannot switch herdr or read the sessions", async () => {
  for (const headers of [{}, { Origin: "null" }, { Origin: "http://evil.example" }, { Origin: "http://127.0.0.1:1" }]) {
    assert.equal((await focus("c", headers)).status, 403);
  }
  for (const target of ["/", "/api/state"]) {
    assert.equal(await request(target, { headers: { Host: "evil.example" } }), 403);
  }
  assert.deepEqual(herdr.calls, []);
});

test("only the files of the map are served", async () => {
  for (const target of ["/../__init__.py", "/%2e%2e%2f__init__.py", "/..%5c__init__.py", "/js", "/nope", "/%00"]) {
    assert.equal(await request(target), 404, target);
  }
  assert.equal(await request("/%"), 400);
});

test("an unchanged file is not sent again", async () => {
  const first = await fetch(`${map}/models/Knight.glb`);
  await first.arrayBuffer();
  assert.equal(await request("/models/Knight.glb", { headers: { "If-None-Match": first.headers.get("etag") } }), 304);
});

test("problems with herdr are explained without quoting its reply", async () => {
  const explain = async (socketPath) => {
    const own = await mount(hexlands({ socketPath }));
    const { error, ...rest } = await (await fetch(`${own}/some/map/api/state`)).json();
    assert.deepEqual(rest, { ok: false, workspaces: [] });
    return error;
  };
  assert.equal(await explain(`${herdr.path}.missing`), "herdr is not running");
  for (const [reply, error] of CASES.errors) {
    herdr.reply = reply;
    assert.equal(await explain(herdr.path), error, reply);
  }
});
