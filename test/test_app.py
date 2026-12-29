"""The map mounted in another Python app. ``index.test.mjs`` tests the same in Node.js."""

import asyncio
import json
import re
import shutil
import tempfile
import threading
from collections.abc import Iterator
from pathlib import Path

import pytest
from starlette.applications import Starlette
from starlette.routing import Mount
from starlette.testclient import TestClient

from herdr_hexlands import create_app
from herdr_hexlands._herdr import clean_title, state_from

CASES = json.loads((Path(__file__).parent / "cases.json").read_text())
ORIGIN = {"Origin": "http://localhost:1"}


class FakeHerdr:
    """Stands in for herdr on a socket of its own. Refuses to focus pane ``w1:p2``."""

    def __init__(self, path: str) -> None:
        self.path = path
        self.calls: list[str] = []
        self.reply: str | None = None

    async def _answer(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        request = json.loads(await reader.readline())
        target = request["params"].get("target")
        self.calls.append(f"{request['method']} {target}" if target else request["method"])
        if self.reply is not None:
            reply = self.reply
        elif not target:
            reply = json.dumps({"result": {"snapshot": CASES["snapshot"]}})
        else:
            refused = target == "w1:p2"
            reply = json.dumps({"error": {"message": "private"}} if refused else {"result": {}})
        writer.write(f"{reply}\n".encode())
        await writer.drain()
        writer.close()


@pytest.fixture
def herdr() -> Iterator[FakeHerdr]:
    directory = tempfile.mkdtemp(prefix="hex-")  # tmp_path is too long for a socket
    fake = FakeHerdr(f"{directory}/h.sock")
    loop = asyncio.new_event_loop()
    loop.run_until_complete(asyncio.start_unix_server(fake._answer, fake.path))
    thread = threading.Thread(target=loop.run_forever)
    thread.start()
    yield fake
    loop.call_soon_threadsafe(loop.stop)
    thread.join()
    loop.close()
    shutil.rmtree(directory)


def _client(socket_path: str) -> TestClient:
    app = create_app(socket_path=socket_path, links=[("Home <1>", "/?a=1&b=2")])
    return TestClient(Starlette(routes=[Mount("/some/map", app)]), base_url="http://localhost:1")


@pytest.fixture
def client(herdr: FakeHerdr) -> TestClient:
    return _client(herdr.path)


def test_the_snapshot_becomes_the_state_of_the_shared_cases() -> None:
    assert state_from(CASES["snapshot"], CASES["home"]) == CASES["state"]
    for raw, clean in CASES["titles"]:
        assert clean_title(raw) == clean


def test_the_page_and_all_it_names_load_below_the_mount(client: TestClient) -> None:
    page = client.get("/some/map")
    assert str(page.url) == "http://localhost:1/some/map/"  # the slash that relative addresses need
    assert '<a href="/?a=1&amp;b=2">Home &lt;1&gt;</a>' in page.text
    assets = re.findall(r'(?:src|href)="([^"]+\.\w+)"', page.text)
    assert "js/main.mjs" in assets
    for asset in assets:
        assert client.get(f"/some/map/{asset}").status_code == 200


def test_herdr_is_read_only_for_an_open_map_and_the_call_is_shared(
    client: TestClient, herdr: FakeHerdr
) -> None:
    client.get("/some/map/")
    assert herdr.calls == []
    states = [client.get("/some/map/api/state").json() for _ in range(3)]
    assert all(state["ok"] and len(state["workspaces"]) == 3 for state in states)
    assert herdr.calls == ["session.snapshot"]


def test_switching_focuses_only_the_sessions_current_pane(client: TestClient, herdr: FakeHerdr) -> None:
    assert client.post("/some/map/api/focus/c", headers=ORIGIN).status_code == 204
    assert herdr.calls == ["session.snapshot", "agent.focus w1:p12"]


def test_a_session_that_is_gone_or_refused_is_reported(client: TestClient, herdr: FakeHerdr) -> None:
    assert client.post("/some/map/api/focus/gone", headers=ORIGIN).status_code == 404
    assert herdr.calls == ["session.snapshot"]
    assert client.post("/some/map/api/focus/d", headers=ORIGIN).status_code == 502


def test_other_sites_cannot_switch_or_read(client: TestClient, herdr: FakeHerdr) -> None:
    for headers in [{}, {"Origin": "null"}, {"Origin": "http://evil.example"}, {"Origin": "http://localhost:2"}]:
        assert client.post("/some/map/api/focus/c", headers=headers).status_code == 403
    for path in ["/some/map/", "/some/map/api/state"]:
        assert client.get(path, headers={"Host": "evil.example"}).status_code == 400
    assert herdr.calls == []


def test_an_unchanged_file_is_not_sent_again(client: TestClient) -> None:
    first = client.get("/some/map/models/Knight.glb")
    assert first.headers["cache-control"] == "no-cache"
    again = client.get("/some/map/models/Knight.glb", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304


def test_problems_are_explained_without_quoting_the_reply(herdr: FakeHerdr) -> None:
    def explain(path: str) -> str:
        state = _client(path).get("/some/map/api/state").json()
        assert (state["ok"], state["workspaces"]) == (False, [])
        return state["error"]

    assert explain(f"{herdr.path}.missing") == "herdr is not running"
    for herdr.reply, error in CASES["errors"]:
        assert explain(herdr.path) == error
