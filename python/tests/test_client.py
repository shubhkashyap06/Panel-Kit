import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from panelkit_cms import PanelKit, PanelKitError
from panelkit_cms.cli import SETUP_SCRIPT, main

NEWS = [{"id": f"n{i}", "title": f"Story {i}", "_meta": {"order": i, "publishedAt": None}} for i in range(5)]
REQUESTS = []


class FakeApi(BaseHTTPRequestHandler):
    """Answers like PanelKit's public API for site "demo"."""

    def log_message(self, *args):  # quiet
        pass

    def send(self, status, body):
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):  # noqa: N802
        url = urlparse(self.path)
        q = parse_qs(url.query)
        REQUESTS.append(self.path)
        parts = url.path.split("/")[1:]  # v1 sites demo ...
        if parts[:3] != ["v1", "sites", "demo"]:
            return self.send(404, {"error": {"code": "not_found", "message": "Site not found"}})
        rest = parts[3:]
        if rest == ["types"]:
            return self.send(200, {"data": [{"id": "news", "kind": "collection"}, {"id": "home", "kind": "single"}]})
        if rest == ["content", "news"]:
            limit, offset = int(q.get("limit", ["50"])[0]), int(q.get("offset", ["0"])[0])
            page = NEWS[offset : offset + limit]
            return self.send(200, {"data": page, "limit": limit, "offset": offset, "hasMore": offset + limit < len(NEWS)})
        if rest[:2] == ["content", "news"] and len(rest) == 3:
            hit = next((n for n in NEWS if n["id"] == rest[2]), None)
            return self.send(200, {"data": hit}) if hit else self.send(404, {"error": {"message": "Entry not found"}})
        if rest == ["single", "home"]:
            return self.send(200, {"data": {"id": "home", "heading": "Welcome"}})
        if rest == ["single", "about"]:
            return self.send(404, {"error": {"message": "Content not published yet"}})
        return self.send(400, {"error": {"message": "Bad request"}})


class ClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), FakeApi)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/"
        cls.cms = PanelKit("demo", cls.url)

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        REQUESTS.clear()

    def test_types(self):
        self.assertEqual([t["id"] for t in self.cms.types()], ["news", "home"])

    def test_collection_passes_options(self):
        page = self.cms.collection("news", limit=2, offset=1, sort="-publishedAt")
        self.assertEqual([n["id"] for n in page["data"]], ["n1", "n2"])
        self.assertTrue(page["hasMore"])
        self.assertIn("limit=2", REQUESTS[0])
        self.assertIn("sort=-publishedAt", REQUESTS[0])

    def test_collection_rejects_unknown_sort(self):
        with self.assertRaises(ValueError):
            self.cms.collection("news", sort="title")

    def test_all_pages_through(self):
        self.assertEqual([n["id"] for n in self.cms.all("news", page_size=2)], [f"n{i}" for i in range(5)])
        self.assertEqual(len(REQUESTS), 3)

    def test_entry_and_missing_entry(self):
        self.assertEqual(self.cms.entry("news", "n3")["title"], "Story 3")
        self.assertIsNone(self.cms.entry("news", "nope"))

    def test_single_and_unpublished_single(self):
        self.assertEqual(self.cms.single("home")["heading"], "Welcome")
        self.assertIsNone(self.cms.single("about"))

    def test_errors_carry_status_and_message(self):
        with self.assertRaises(PanelKitError) as ctx:
            PanelKit("other", self.url).types()
        self.assertEqual(ctx.exception.status, 404)
        self.assertEqual(ctx.exception.message, "Site not found")

    def test_unreachable_server(self):
        with self.assertRaises(PanelKitError) as ctx:
            PanelKit("demo", "http://127.0.0.1:9", timeout=2).types()
        self.assertEqual(ctx.exception.status, 0)

    def test_ids_are_escaped(self):
        self.assertIsNone(self.cms.entry("news", "../types"))
        self.assertIn("..%2Ftypes", REQUESTS[0])

    def test_requires_site_and_url(self):
        with self.assertRaises(ValueError):
            PanelKit("", self.url)
        with self.assertRaises(ValueError):
            PanelKit("demo", "")

    def test_cli_get(self):
        self.assertEqual(main(["get", "demo", "home", "--api", self.url]), 0)
        self.assertEqual(main(["get", "demo", "missing", "--api", self.url]), 1)


class BundledScriptTest(unittest.TestCase):
    def test_setup_script_is_packaged(self):
        self.assertTrue(SETUP_SCRIPT.is_file())

    def test_setup_script_matches_create_panelkit(self):
        source = Path(__file__).resolve().parents[2] / "create-panelkit" / "index.mjs"
        if not source.is_file():
            self.skipTest("not inside the PanelKit repository")
        self.assertEqual(
            SETUP_SCRIPT.read_bytes(), source.read_bytes(),
            "python/src/panelkit_cms/create_panelkit.mjs is out of date: run `npm run sync:python`",
        )


if __name__ == "__main__":
    unittest.main()
