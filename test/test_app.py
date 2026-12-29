"""The map mounted in another app, below a path of its own."""

import base64
import hashlib
import re

import pytest
from starlette.applications import Starlette
from starlette.routing import Mount
from starlette.testclient import TestClient

from herdr_hexlands import FocusError, create_app

STATE = {"ok": True, "workspaces": []}


@pytest.fixture
def focused() -> list[str]:
    return []


@pytest.fixture
def client(focused: list[str]) -> TestClient:
    async def focus(terminal_id: str) -> None:
        focused.append(terminal_id)
        if terminal_id == "gone":
            raise LookupError
        if terminal_id == "refused":
            raise FocusError

    app = create_app(lambda: STATE, focus, links=[("Home <1>", "/?a=1&b=2")])
    return TestClient(Starlette(routes=[Mount("/some/map", app)]), base_url="http://localhost:1")


def test_the_page_and_all_it_names_load_below_the_mount(client: TestClient) -> None:
    page = client.get("/some/map")  # redirects to the slash that relative addresses need
    assert str(page.url) == "http://localhost:1/some/map/"
    assets = re.findall(r'(?:src|href)="([^"]+\.\w+)"', page.text)
    assert {"style.css", "js/main.mjs"} <= set(assets)
    for asset in assets:
        assert client.get(f"/some/map/{asset}").status_code == 200


def test_the_policy_allows_only_this_server_and_the_import_map(client: TestClient) -> None:
    page = client.get("/some/map/")
    policy = page.headers["content-security-policy"]
    import_map = re.search(r'<script type="importmap">(.*?)</script>', page.text, re.DOTALL)[1]
    digest = base64.b64encode(hashlib.sha256(import_map.encode()).digest()).decode()
    assert f"script-src 'self' 'sha256-{digest}';" in policy
    assert "http" not in policy


def test_links_are_escaped(client: TestClient) -> None:
    assert '<a href="/?a=1&amp;b=2">Home &lt;1&gt;</a>' in client.get("/some/map/").text


def test_state_is_passed_on_and_not_stored(client: TestClient) -> None:
    response = client.get("/some/map/api/state")
    assert (response.json(), response.headers["cache-control"]) == (STATE, "no-store")


@pytest.mark.parametrize(("terminal_id", "status"), [("term_1", 204), ("gone", 404), ("refused", 502)])
def test_switching_reports_the_outcome(
    client: TestClient, focused: list[str], terminal_id: str, status: int
) -> None:
    headers = {"Origin": "http://localhost:1"}
    response = client.post(f"/some/map/api/focus/{terminal_id}", headers=headers)
    assert (response.status_code, focused) == (status, [terminal_id])


@pytest.mark.parametrize("origin", [None, "null", "http://evil.example", "http://localhost:2"])
def test_other_sites_cannot_switch(client: TestClient, focused: list[str], origin: str | None) -> None:
    headers = {"Origin": origin} if origin else {}
    assert client.post("/some/map/api/focus/term_1", headers=headers).status_code == 403
    assert focused == []


def test_an_unchanged_file_is_not_sent_again(client: TestClient) -> None:
    first = client.get("/some/map/models/Knight.glb")
    assert first.headers["cache-control"] == "no-cache"
    again = client.get("/some/map/models/Knight.glb", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304
