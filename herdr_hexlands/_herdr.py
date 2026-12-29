"""Reads the agent sessions from herdr's socket, and switches between them.

``herdr.mjs`` is the same in JavaScript; ``test/cases.json`` holds both to it.

The socket can also type into panes. Only ``session.snapshot`` and ``agent.focus``
are ever sent. Errors never quote a reply, because they are shown and logged.
"""

import asyncio
import json
import os
import sys
import time
import unicodedata
from pathlib import Path
from typing import Any

_TIMEOUT = 5.0
_MAX_REPLY_BYTES = 16 * 1024 * 1024
_SHARED_FOR = 1.0
_STATUSES = {"blocked", "done", "working", "idle"}


class HerdrError(Exception):
    """herdr could not be reached or gave an unusable reply."""


def clean_title(raw: str) -> str:
    """The title without spinner frames, icon-font glyphs and control characters."""
    visible = "".join(
        " " if unicodedata.category(c)[0] == "C" or "\u2800" <= c <= "\u28ff" else c for c in raw
    )
    words = visible.split()
    # Agents animate a spinner in the terminal title, and some put a logo before it.
    while words and (words[0] == "π" or not any(c.isalnum() for c in words[0])):
        words.pop(0)
    return " ".join(words)


def _display_path(cwd: str, home: str) -> str:
    return f"~{cwd[len(home):]}" if cwd == home or cwd.startswith(f"{home}/") else cwd


def state_from(snapshot: dict[str, Any], home: str) -> dict[str, Any]:
    """Turn herdr's snapshot into what the map reads: workspaces > tabs > agent panes."""
    names = {
        **{w["workspace_id"]: w for w in snapshot["workspaces"]},
        **{t["tab_id"]: t for t in snapshot["tabs"]},
    }

    def named(kind: str, key: str) -> dict[str, Any]:
        name = names.get(key, {})
        return {kind: key, "label": name.get("label") or key, "number": name.get("number") or 0}

    workspaces: dict[str, dict[str, Any]] = {}
    tabs: dict[str, dict[str, Any]] = {}
    for pane in snapshot["panes"]:
        if not pane.get("agent"):
            continue  # a plain shell
        workspace_id, tab_id = pane["workspace_id"], pane["tab_id"]
        if workspace_id not in workspaces:
            workspaces[workspace_id] = {**named("workspace_id", workspace_id), "tabs": []}
        if tab_id not in tabs:
            tabs[tab_id] = {**named("tab_id", tab_id), "panes": []}
            workspaces[workspace_id]["tabs"].append(tabs[tab_id])
        status = pane["agent_status"]
        tabs[tab_id]["panes"].append(
            {
                "pane_id": pane["pane_id"],
                "terminal_id": pane["terminal_id"],
                "agent": pane["agent"],
                "agent_status": status if status in _STATUSES else "unknown",
                "title": clean_title(pane.get("terminal_title_stripped") or "") or pane["agent"],
                "cwd": _display_path(pane.get("cwd") or "", home),
            }
        )

    for workspace in workspaces.values():
        workspace["tabs"].sort(key=lambda t: t["number"])
    for tab in tabs.values():
        # Pane ids look like "w2:p12"; length first puts p5 before p12.
        tab["panes"].sort(key=lambda p: (len(p["pane_id"]), p["pane_id"]))
    return {"ok": True, "workspaces": sorted(workspaces.values(), key=lambda w: w["number"])}


class Herdr:
    """The herdr that runs on this computer."""

    def __init__(self, socket_path: str | Path | None = None) -> None:
        path = socket_path or os.environ.get("HERDR_SOCKET_PATH") or "~/.config/herdr/herdr.sock"
        self._path = str(Path(path).expanduser())
        self._shared: tuple[float, asyncio.Future[dict[str, Any]]] | None = None

    async def _exchange(self, request: bytes) -> bytes:
        async with asyncio.timeout(_TIMEOUT):
            reader, writer = await asyncio.open_unix_connection(self._path, limit=_MAX_REPLY_BYTES)
            try:
                writer.write(request)
                await writer.drain()
                return await reader.readline()
            finally:
                writer.close()

    async def _call(self, method: str, params: dict[str, str]) -> dict[str, Any]:
        if sys.platform == "win32":
            raise HerdrError("the Python version of the map cannot reach herdr on Windows")
        request = {"id": "herdr-hexlands", "method": method, "params": params}
        try:
            result = json.loads(await self._exchange(json.dumps(request).encode() + b"\n"))["result"]
        except TimeoutError:
            raise HerdrError("herdr did not answer in time") from None
        except (FileNotFoundError, ConnectionRefusedError):
            raise HerdrError("herdr is not running") from None
        except OSError as error:
            raise HerdrError(f"herdr cannot be reached ({type(error).__name__})") from None
        except (ValueError, KeyError, TypeError):
            raise HerdrError("herdr gave an unexpected reply") from None
        return result

    async def _read(self) -> dict[str, Any]:
        result = await self._call("session.snapshot", {})
        try:
            return state_from(result["snapshot"], str(Path.home()))
        except (KeyError, TypeError, AttributeError):
            raise HerdrError("herdr gave an unexpected snapshot") from None

    async def state(self) -> dict[str, Any]:
        """What the map shows now. Several open maps share one call to herdr."""
        if self._shared is None or time.monotonic() - self._shared[0] > _SHARED_FOR:
            self._shared = (time.monotonic(), asyncio.ensure_future(self._read()))
        # Shielded: one map that goes away must not cancel the call for the others.
        return await asyncio.shield(self._shared[1])

    async def focus(self, terminal_id: str) -> bool:
        """Switch to a session. False when the session is gone."""
        # herdr can reuse a pane id, so the terminal's pane is looked up right before.
        for workspace in (await self._read())["workspaces"]:
            for tab in workspace["tabs"]:
                for pane in tab["panes"]:
                    if pane["terminal_id"] == terminal_id:
                        await self._call("agent.focus", {"target": pane["pane_id"]})
                        return True
        return False
