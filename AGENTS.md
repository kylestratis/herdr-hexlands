# Herdr Hexlands

Last verified: 2026-12-31

A 3D map of the agent sessions in [herdr](https://herdr.dev). It runs as a herdr plugin, or
inside someone's Python or Node.js server. This file is for changing the code. To install
or embed the map, and for its HTTP interface, see [README.md](README.md#for-ai-agents).

## Checks

```sh
node --test
uv run pytest         # the Python part
```

Run both after a change. They use a fake herdr, so they do not touch real sessions. They do
not draw the map either: look at visible changes in a browser (`node server.mjs`, then
`http://localhost:4779/`).

That server reads the person's real herdr. Do not open a session from the map, or call
`POST /api/focus/...`, as a test: it moves their screen and marks a `done` session as seen.

## Layout

| | |
|---|---|
| `herdr_hexlands/public/` | the map: `js/main.mjs` draws the state, `js/landscape.mjs` generates the land |
| `herdr_hexlands/public/js/packs/` | biomes, villages and villagers, as data |
| `herdr_hexlands/__init__.py`, `_herdr.py` | serve it and talk to herdr, in Python |
| `index.mjs`, `herdr.mjs` | the same in Node.js |
| `server.mjs` | the herdr plugin: runs `index.mjs` on a port of its own |
| `test/cases.json` | what herdr sends and what the map gets, for both languages |

## Keep these true

- **Two servers, one behavior.** `index.mjs` and `herdr.mjs` match
  `herdr_hexlands/__init__.py` and `_herdr.py`. Change both, and put new cases for herdr's
  data in `test/cases.json`, which tests both.
- **Only `session.snapshot` and `agent.focus`** are sent to herdr. Its socket can also type
  into panes.
- **The Host and Origin checks and the content security policy stay.** They keep other
  websites from reading and switching sessions.
- **Error messages never quote herdr's reply.** They are shown and logged.
- **Sessions are identified by `terminal_id`.** herdr can reuse a `pane_id`.
- **No build step, no Node.js dependencies**, and nothing loaded from other servers.
- **Addresses in the page are relative**, so that it works under any path.
- **Biomes, villages and villagers are data.** Add them as
  [packs](herdr_hexlands/public/js/packs/README.md), not as cases in the map's code.
- **Models need a license that allows sharing**, and an entry in
  [CREDITS.md](herdr_hexlands/public/models/CREDITS.md).

This repository is public. Session titles, workspace names and paths from a real herdr can be
private: keep them out of tests, screenshots, issues and commits.
