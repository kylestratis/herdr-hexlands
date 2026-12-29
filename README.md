# Herdr Hexlands

Shows your [herdr](https://herdr.dev) agents as villagers on a generated 3D map, in the
browser. See at a glance who is blocked or done, and double-click a villager to jump to
its session. Run it as a herdr plugin, or as part of your own Python web app.

![Workspaces as camps on a green landscape, two of them red because an agent is blocked](docs/meadow.webp)

- **States you can read from the whole map.** Every villager has an icon, and a camp with
  a blocked or finished agent has colored ground and shows its name.
- **Generated landscapes.** Each number gives another land. It grows as workspaces open,
  and camps keep their place.
- **Biomes and villages that combine freely.** Meadow, winter forest, desert or badlands,
  with humans or orcs. Your own models and sprites go in as [packs](herdr_hexlands/public/js/packs/README.md).

![The same map as a winter forest with orc camps](docs/winter-orcs.webp)

## Install

You need herdr 0.9.1 or newer and [Node.js](https://nodejs.org) 20.6 or newer.

```sh
herdr plugin install kylestratis/herdr-hexlands
```

## Use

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

### What you see

Each workspace is a camp, and one with more than four agents gets another camp next to
it. Each pane that runs an agent is a villager; plain shells are left out.

| State | Villager |
|---|---|
| blocked | stands in front and waves |
| done | sits at the table |
| working | trains |
| idle | sits by the fire |
| unknown | waits outside the gate |

### Controls

| | |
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

## Settings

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

## In your own dashboard

### Python: in the same process

`herdr_hexlands.create_app` returns an ASGI app to mount in FastAPI, Starlette or
anything else that can mount one. It needs neither Node.js nor the herdr plugin, and it
starts nothing in the background: your app says what to show and how to switch.

```sh
pip install "herdr-hexlands @ git+https://github.com/kylestratis/herdr-hexlands"
```

```python
from fastapi import FastAPI
from herdr_hexlands import create_app

def state():
    return {"ok": True, "workspaces": [...]}  # called every 2 s per open map: do not block

async def focus(terminal_id):
    ...  # LookupError: the session is gone. herdr_hexlands.FocusError: herdr refused.

app = FastAPI()
app.mount("/map", create_app(state, focus, links=[("Home", "/")]))
```

The state has herdr's workspaces, their tabs, and only the panes that run an agent. When
herdr cannot be read, it is `{"ok": False, "error": "why", "workspaces": []}`.

```json
{"ok": true, "workspaces": [
  {"workspace_id": "w1", "label": "api", "number": 1, "tabs": [
    {"tab_id": "w1:t1", "label": "main", "number": 1, "panes": [
      {"pane_id": "w1:p1", "terminal_id": "term_1", "agent": "claude",
       "agent_status": "blocked", "title": "Fix the login redirect", "cwd": "~/api"}
    ]}
  ]}
]}
```

Only pages of your app can switch sessions, but your app has to refuse requests whose
`Host` is not its own, for example with Starlette's `TrustedHostMiddleware`.

### Anything else: in a frame

With the plugin running, pages served from your own computer can show the map in a frame:

```html
<iframe src="http://localhost:4779" title="Agent map"></iframe>
```

A page with a content security policy has to allow it in `frame-src`.

## What it can do

This is about the herdr plugin; in your own app, the map does what your app lets it do.
The plugin runs two herdr commands: `api snapshot`, every two seconds while the map is
open, and `agent focus`, when you open a session. It never types into, creates or closes
a pane. The server only answers this computer, refuses requests made by other sites, and
sends nothing anywhere. The page loads nothing from the internet.

## Development

```sh
herdr plugin link .   # use this directory as the plugin
node server.mjs       # or run it alone, with herdr on the PATH
node --test
uv run pytest         # the Python part
```

There is nothing to build. The map itself is in `herdr_hexlands/public/`: `js/main.mjs`
draws the state and `js/landscape.mjs` generates the land. For the plugin, `server.mjs`
serves it and talks to herdr, and `snapshot.mjs` turns herdr's snapshot into the state.
For Python apps, `herdr_hexlands/__init__.py` serves it. To add biomes, villages and villagers,
see [Adding to the map](herdr_hexlands/public/js/packs/README.md).

## Credits

Hexlands began as [herdr-medieval](https://github.com/gabrielbarretoo/herdr-medieval) by
Gabriel Barreto, and still uses much of its scene, camera and animation code. The models
are by [Kay Lousberg](https://kaylousberg.com) (CC0, see
[the list](herdr_hexlands/public/models/CREDITS.md)), and the 3D library is
[three.js](https://threejs.org) (MIT).

[MIT license](LICENSE).
