"""Read published content from a PanelKit site.

    from panelkit_cms import PanelKit

    cms = PanelKit(site_id="my-site", api_url="https://my-cms.vercel.app")
    news = cms.collection("news", limit=3)["data"]
    home = cms.single("home")

Only the Python standard library is used. The public API needs no key: it returns
published content only.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Iterator, List, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

__all__ = ["PanelKit", "PanelKitError", "__version__"]
__version__ = "0.1.0"

Entry = Dict[str, Any]


class PanelKitError(Exception):
    """The API answered with an error (``status`` is the HTTP status, 0 when unreachable)."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


class PanelKit:
    """Client for one site's public content API."""

    SORTS = ("order", "-publishedAt")

    def __init__(self, site_id: str, api_url: str, timeout: float = 10.0) -> None:
        if not site_id:
            raise ValueError("site_id is required")
        if not api_url:
            raise ValueError("api_url is required")
        self.site_id = site_id
        self.api_url = api_url.rstrip("/")
        self.timeout = timeout
        self._base = f"{self.api_url}/v1/sites/{quote(site_id, safe='')}"

    def _get(self, path: str) -> Any:
        req = Request(self._base + path, headers={"Accept": "application/json", "User-Agent": f"panelkit-cms/{__version__}"})
        try:
            with urlopen(req, timeout=self.timeout) as res:  # noqa: S310 (the URL is the site's own API)
                return json.loads(res.read().decode("utf-8"))
        except HTTPError as e:
            message = f"Request failed ({e.code})"
            try:
                message = json.loads(e.read().decode("utf-8"))["error"]["message"]
            except Exception:  # noqa: BLE001 (keep the generic message)
                pass
            raise PanelKitError(e.code, message) from None
        except URLError as e:
            raise PanelKitError(0, f"Could not reach {self.api_url}: {e.reason}") from None

    def types(self) -> List[Dict[str, Any]]:
        """All content types and their fields."""
        return self._get("/types")["data"]

    def collection(self, type_id: str, limit: Optional[int] = None, offset: Optional[int] = None, sort: Optional[str] = None) -> Dict[str, Any]:
        """One page of published items: ``{"data": [...], "limit", "offset", "hasMore"}``.

        ``sort`` is ``"order"`` (the order editors set, default) or ``"-publishedAt"`` (newest first).
        """
        if sort is not None and sort not in self.SORTS:
            raise ValueError(f"sort must be one of {self.SORTS}")
        q = {k: v for k, v in (("limit", limit), ("offset", offset), ("sort", sort)) if v is not None}
        qs = f"?{urlencode(q)}" if q else ""
        return self._get(f"/content/{quote(type_id, safe='')}{qs}")

    def all(self, type_id: str, sort: Optional[str] = None, page_size: int = 100) -> Iterator[Entry]:
        """Every published item in a collection, fetched page by page."""
        offset = 0
        while True:
            page = self.collection(type_id, limit=page_size, offset=offset, sort=sort)
            yield from page["data"]
            if not page.get("hasMore") or not page["data"]:
                return
            offset += len(page["data"])

    def entry(self, type_id: str, entry_id: str) -> Optional[Entry]:
        """One published item, or None if it does not exist or is not published."""
        try:
            return self._get(f"/content/{quote(type_id, safe='')}/{quote(entry_id, safe='')}")["data"]
        except PanelKitError as e:
            if e.status == 404:
                return None
            raise

    def single(self, type_id: str) -> Optional[Entry]:
        """A single page's published fields, or None if it has not been published yet."""
        try:
            return self._get(f"/single/{quote(type_id, safe='')}")["data"]
        except PanelKitError as e:
            if e.status == 404:
                return None
            raise
