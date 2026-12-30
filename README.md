# Herdr Hexlands

Shows your [herdr](https://herdr.dev) agents as villagers on a generated 3D map, in the
browser. See at a glance who is blocked or done, and double-click a villager to jump to
its session.

![Workspaces as camps on a green landscape, two of them red because an agent is blocked](docs/meadow.webp)

- **States you can read from the whole map.** Every villager has an icon, and a camp with
  a blocked or finished agent has colored ground and shows its name.
- **Generated landscapes.** Each number gives another land. It grows as workspaces open,
  and camps keep their place.
- **Biomes and villages that combine freely.** Meadow, winter forest, desert or badlands,
  with humans or orcs. Your own models and sprites go in as [packs](herdr_hexlands/public/js/packs/README.md).

![The same map as a winter forest with orc camps](docs/winter-orcs.webp)

## Which setup do you want?

All of them need herdr 0.9.1 or newer, running on the same computer.

| You want | Use | Also needs |
|---|---|---|
| just the map | [the herdr plugin](#install-the-plugin) | Node.js 20.6+ |
| the map in your Python dashboard | [`create_app()`](#python) | Python 3.11+, macOS or Linux |
| the map in your Node.js dashboard | [`hexlands()`](#nodejs) | Node.js 20.6+ |
| the map in any other dashboard | [the plugin, in a frame](#other-servers) | Node.js 20.6+ |

In a Python or Node.js dashboard the map runs in your server's own process. You need
neither the plugin nor a second server.

Setting this up with a coding agent? Point it at [For AI agents](#for-ai-agents).

## Install the plugin

```sh
herdr plugin install kylestratis/herdr-hexlands
```

Later, `herdr plugin update kylestratis.herdr-hexlands` gets the newest version, and
`herdr plugin uninstall kylestratis.herdr-hexlands` removes it.

### Open the map

```sh
herdr plugin action invoke kylestratis.herdr-hexlands.open
```

This opens a herdr tab that runs the map, and the map itself at
<http://localhost:4779>. Close the tab to stop it. If the map is already running, only
the browser opens.

To open it with a key, add this to herdr's configuration:

```toml
[[keys.command]]
key = "prefix+m"
type = "plugin_action"
command = "kylestratis.herdr-hexlands.open"
description = "open the map"
```

### Settings

Optional, in `config.json` in the directory that
`herdr plugin config-dir kylestratis.herdr-hexlands` prints. Restart the map to apply them.

```json
{
  "port": 4779,
  "openBrowser": true,
  "terminalApp": "Ghostty"
}
```

`terminalApp` is the app to bring to the front when you open a session (macOS only). By
default the browser stays in front.

## Using the map

Each workspace is a camp, and one with more than four agents gets another camp next to
it. Each pane that runs an agent is a villager; plain shells are left out.

| State | Villager |
|---|---|
| blocked | stands in front and waves |
| done | sits at the table |
| working | trains |
| idle | sits by the fire |
| unknown | waits outside the gate |

| To | Do |
|---|---|
| Click a villager | show its session |
| Double-click it, or "Open in herdr" | switch herdr to the session |
| "Idle villager", or `.` | go to the next blocked, done or idle session |
| Drag, or `W` `A` `S` `D` | move |
| Scroll | zoom |
| `Q` and `E` | rotate |
| `0` | show every camp |

⚙ has the biome, village, landscape number, speeds and label size. They are kept in the
browser. herdr marks a `done` session as seen when you open it.

## In your own dashboard

One line adds the map to a dashboard you already run. It brings everything it needs and
reads herdr by itself, only while a map is open.

### Python

For FastAPI, Starlette, or anything else that can mount an ASGI app, on macOS and Linux:

```sh
pip install "herdr-hexlands @ git+https://github.com/kylestratis/herdr-hexlands"
```

```python
from fastapi import FastAPI
from herdr_hexlands import create_app

app = FastAPI()
app.mount("/map", create_app())
```

### Node.js

For Express, Connect, or a plain `http` server:

```sh
npm install github:kylestratis/herdr-hexlands
```

```js
import express from "express";
import { hexlands } from "herdr-hexlands";

const app = express();
app.use("/map", hexlands());
app.listen(3000, "127.0.0.1");
```

### Options

All optional:

| Python | Node.js | |
|---|---|---|
| `links=[("Home", "/")]` | `links: [["Home", "/"]]` | pages of yours to link to from the map |
| `terminal_app="Ghostty"` | `terminalApp: "Ghostty"` | the app to bring to the front when you open a session (macOS only) |
| `socket_path="..."` | `socketPath: "..."` | herdr's socket, if it is neither in `HERDR_SOCKET_PATH` nor at `~/.config/herdr/herdr.sock` |

The map only answers at `localhost` or `127.0.0.1`. To show it as a panel, put your own
path in a frame: `<iframe src="/map/" title="Agent map"></iframe>`.

### Other servers

A web page cannot reach herdr's socket itself, so servers in other languages need the
plugin. While it runs, pages served from your own computer can show the map in a frame:

```html
<iframe src="http://localhost:4779" title="Agent map"></iframe>
```

A page with a content security policy has to allow it in `frame-src`.

## What it can do

The map sends herdr two requests: `session.snapshot`, every two seconds while a map is
open, and `agent.focus`, when you open a session. It never types into, creates or closes
a pane. It only answers this computer, refuses requests made by other sites, and
sends nothing anywhere. The page loads nothing from the internet.

## Troubleshooting

| You see | Do |
|---|---|
| "herdr is not running" | Start herdr. If its socket is not at `~/.config/herdr/herdr.sock`, set `HERDR_SOCKET_PATH` or the option for it. The map recovers by itself. |
| no villagers | Only panes in which herdr detects an agent are shown. Start one. |
| "Port 4779 is taken by another program" | Set another `port` in [`config.json`](#settings). |
| 403 or "Invalid host header" | Open the map at `localhost` or `127.0.0.1`, not at a network name or address. |
| "This session is gone." | It was closed after the map last looked. |
| the terminal stays behind the browser | Set `terminalApp` (`terminal_app` in Python). macOS only. |

## For AI agents

Facts for coding agents that install, embed or change this project.

### Set it up for someone

1. Pick the setup from [the table](#which-setup-do-you-want). If they have a Python or
   Node.js server, mount the map in it; do not start a second one.
2. For the plugin, run `herdr plugin install kylestratis/herdr-hexlands --yes`. Ask the
   person before you do: `--yes` skips herdr's own question.
3. To embed it, add the one line from [Python](#python) or [Node.js](#nodejs). Do not write
   code that reads herdr, and do not copy files out of this repository.
4. Mount it before any catch-all route. Link to it, or frame it, with the slash at the
   end: `/map/`.
5. Keep the server on `127.0.0.1`. Requests with any other Host than `localhost` or
   `127.0.0.1` get a 403, and there is no option to change that.
6. Check it, with your own port and path:

   ```sh
   curl -s http://localhost:3000/map/api/state
   ```

   `"ok":true` means that herdr was read. Then open the page in a browser if you can: it
   needs WebGL.

### HTTP interface

Below the path of the mount. The plugin serves it at `http://localhost:4779/`.

| Request | Answer |
|---|---|
| `GET /` | the page |
| `GET /api/state` | always 200: `{"ok": true, "workspaces": [...]}`, or `{"ok": false, "error": "...", "workspaces": []}` when herdr cannot be read |
| `POST /api/focus/<terminal_id>` | 204 switched, 403 `Origin` is not this server, 404 session gone, 502 herdr failed or refused |

`workspaces[].tabs[].panes[]` have `pane_id`, `terminal_id`, `agent`, `agent_status`
(`blocked`, `done`, `working`, `idle` or `unknown`), `title` and `cwd`. `test/cases.json`
has a full example.

- `focus` moves the person's screen and marks a `done` session as seen. Do not call it to
  test an installation.
- Titles and paths can be private. Do not paste them into issues, commits or logs.
- herdr can reuse a `pane_id`. Identify sessions by `terminal_id`.

### Change this repository

Run `node --test` and `uv run pytest` after a change. Both use a fake herdr, so they do
not touch real sessions. Look at changes to the map in a browser too: the tests do not
draw it.

Keep these true:

- **Two servers, one behavior.** `index.mjs` and `herdr.mjs` match
  `herdr_hexlands/__init__.py` and `_herdr.py`. Change both, and put new cases for herdr's
  data in `test/cases.json`, which tests both.
- **Only `session.snapshot` and `agent.focus`** are sent to herdr. Its socket can also type
  into panes.
- **Error messages never quote herdr's reply.** They are shown and logged.
- **The Host and Origin checks and the content security policy stay.** They keep other
  websites from reading and switching sessions.
- **No build step, no Node.js dependencies**, and nothing loaded from other servers.
  Addresses in the page are relative, so that it works under any path.
- **Biomes, villages and villagers are data.** Add them as
  [packs](herdr_hexlands/public/js/packs/README.md), not as cases in the map's code.
- **Models need a license that allows sharing**, and an entry in
  [CREDITS.md](herdr_hexlands/public/models/CREDITS.md).

## Development

```sh
herdr plugin link .   # use this directory as the plugin
node server.mjs       # or run it alone
node --test
uv run pytest         # the Python part
```

There is nothing to build.

| | |
|---|---|
| `herdr_hexlands/public/` | the map: `js/main.mjs` draws the state, `js/landscape.mjs` generates the land |
| `herdr_hexlands/__init__.py`, `_herdr.py` | serve it and talk to herdr, in Python |
| `index.mjs`, `herdr.mjs` | the same in Node.js |
| `server.mjs` | the herdr plugin: runs `index.mjs` on a port of its own |
| `test/cases.json` | what herdr sends and what the map gets, for both languages |

To add biomes, villages and villagers, see
[Adding to the map](herdr_hexlands/public/js/packs/README.md).

## Credits

Hexlands began as [herdr-medieval](https://github.com/gabrielbarretoo/herdr-medieval) by
Gabriel Barreto, and still uses much of its scene, camera and animation code. The models
are by [Kay Lousberg](https://kaylousberg.com) (CC0, see
[the list](herdr_hexlands/public/models/CREDITS.md)), and the 3D library is
[three.js](https://threejs.org) (MIT).

[MIT license](LICENSE).
