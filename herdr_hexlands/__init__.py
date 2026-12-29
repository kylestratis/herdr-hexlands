"""Serves the map from inside a Python web app, in that app's own process.

``server.mjs`` does the same as a program of its own, for the herdr plugin.
"""

import base64
import hashlib
import html
import re
from collections.abc import Awaitable, Callable, Iterable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

__all__ = ["FocusError", "create_app"]

_PUBLIC = Path(__file__).parent / "public"


class FocusError(Exception):
    """herdr could not switch to a session."""


class _Files(StaticFiles):
    """Has the browser check every file on every load, so an update shows at once."""

    def file_response(self, *args: Any, **kwargs: Any) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


def _policy(page: str) -> str:
    """Nothing from other servers, and no inline script but the import map."""
    import_map = re.search(r'<script type="importmap">(.*?)</script>', page, re.DOTALL)[1]
    digest = base64.b64encode(hashlib.sha256(import_map.encode()).digest()).decode()
    return (
        f"default-src 'none'; script-src 'self' 'sha256-{digest}'; style-src 'self'; "
        "img-src 'self' blob: data:; connect-src 'self' blob: data:; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
    )


def create_app(
    state: Callable[[], dict[str, Any]],
    focus: Callable[[str], Awaitable[None]],
    links: Iterable[tuple[str, str]] = (),
) -> Starlette:
    """Return an ASGI app to mount under any path.

    The app that mounts it decides who may see the map, and must refuse requests
    whose Host is not its own.

    Args:
        state: Returns what the map shows, in the form described in the README.
            Called every two seconds for each open map, so it must not block.
        focus: Switches herdr to the session with this ``terminal_id``. Raises
            ``LookupError`` if the session is gone and ``FocusError`` if herdr refuses.
        links: Label and address of pages to link to from the map.
    """
    page = (_PUBLIC / "index.html").read_text(encoding="utf-8")
    headers = {"Content-Security-Policy": _policy(page), "Cache-Control": "no-cache"}
    anchors = " · ".join(
        f'<a href="{html.escape(url)}">{html.escape(label)}</a>' for label, url in links
    )
    if anchors:
        page = page.replace("<!-- links -->", f'<nav aria-label="Pages">{anchors}</nav>')

    async def index(request: Request) -> Response:
        return HTMLResponse(page, headers=headers)

    async def get_state(request: Request) -> Response:
        return JSONResponse(state(), headers={"Cache-Control": "no-store"})

    async def post_focus(request: Request) -> Response:
        # Browsers name the page that sends a POST: only this site may switch herdr.
        host = request.headers.get("host")
        if not host or urlsplit(request.headers.get("origin", "")).netloc != host:
            return Response(status_code=403)
        try:
            await focus(request.path_params["terminal_id"])
        except LookupError:
            return Response(status_code=404)
        except FocusError:
            return Response(status_code=502)
        return Response(status_code=204)

    return Starlette(
        routes=[
            Route("/", index),
            Route("/api/state", get_state),
            Route("/api/focus/{terminal_id}", post_focus, methods=["POST"]),
            Mount("/", _Files(directory=_PUBLIC)),
        ]
    )
