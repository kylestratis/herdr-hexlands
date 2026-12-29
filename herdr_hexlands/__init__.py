"""The map as part of a Python web app, in that app's own process.

``index.mjs`` is the same for Node.js.
"""

import asyncio
import base64
import hashlib
import html
import logging
import re
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from herdr_hexlands._herdr import Herdr, HerdrError

__all__ = ["create_app"]

_PUBLIC = Path(__file__).parent / "public"
_logger = logging.getLogger(__name__)


class _Files(StaticFiles):
    """Has the browser check every file on every load, so an update shows at once."""

    def file_response(self, *args: Any, **kwargs: Any) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


def _policy(page: str) -> str:
    """Nothing from other servers, no inline script but the import map, and only
    pages on this computer may put the map in a frame."""
    import_map = re.search(r'<script type="importmap">(.*?)</script>', page, re.DOTALL)[1]
    digest = base64.b64encode(hashlib.sha256(import_map.encode()).digest()).decode()
    return (
        f"default-src 'none'; script-src 'self' 'sha256-{digest}'; style-src 'self'; "
        "img-src 'self' blob: data:; connect-src 'self' blob: data:; "
        "base-uri 'none'; form-action 'none'; "
        "frame-ancestors http://localhost:* http://127.0.0.1:*"
    )


async def _raise_app(name: str) -> None:
    """Bring an app to the front (macOS)."""
    process = await asyncio.create_subprocess_exec(
        "/usr/bin/open", "-a", name, stderr=asyncio.subprocess.DEVNULL
    )
    if await process.wait() != 0:
        _logger.warning("Could not bring %r to the front", name)


def create_app(
    *,
    links: Iterable[tuple[str, str]] = (),
    terminal_app: str = "",
    socket_path: str | Path | None = None,
) -> Starlette:
    """Return the map as an ASGI app, to mount under any path.

    It reads herdr only while a map is open, and answers only this computer.

    Args:
        links: Label and address of pages of your app to link to from the map.
        terminal_app: The app to bring to the front when a session is opened, for
            example ``"Ghostty"`` (macOS only).
        socket_path: herdr's socket, if it is neither in ``HERDR_SOCKET_PATH`` nor
            in the default place.
    """
    herdr = Herdr(socket_path)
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
        try:
            state = await herdr.state()
        except HerdrError as error:
            state = {"ok": False, "error": str(error), "workspaces": []}
        return JSONResponse(state, headers={"Cache-Control": "no-store"})

    async def post_focus(request: Request) -> Response:
        # Browsers name the page that sends a POST: only this site may switch herdr.
        if urlsplit(request.headers.get("origin", "")).netloc != request.headers["host"]:
            return Response(status_code=403)
        try:
            if not await herdr.focus(request.path_params["terminal_id"]):
                return Response(status_code=404)
        except HerdrError as error:
            _logger.warning("Could not switch: %s", error)
            return Response(status_code=502)
        if terminal_app and sys.platform == "darwin":
            await _raise_app(terminal_app)
        return Response(status_code=204)

    return Starlette(
        routes=[
            Route("/", index),
            Route("/api/state", get_state),
            Route("/api/focus/{terminal_id}", post_focus, methods=["POST"]),
            Mount("/", _Files(directory=_PUBLIC)),
        ],
        # Another site can point its own name at this computer; its Host gives it away.
        middleware=[Middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])],
    )
