"""``panelkit`` command.

    panelkit create my-cms        set up PanelKit on your own Firebase + Vercel (needs Node 20+)
    panelkit get <site> <type>    print published content as JSON
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import List, Optional

from . import PanelKit, PanelKitError, __version__

SETUP_SCRIPT = Path(__file__).with_name("create_panelkit.mjs")


def _node() -> Optional[str]:
    node = shutil.which("node")
    if not node:
        return None
    try:
        out = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=20).stdout.strip()
        major = int(out.lstrip("v").split(".")[0])
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    return node if major >= 20 else None


def create(args: List[str]) -> int:
    """Runs the setup command bundled with this package (the same script as `npx create-panelkit`)."""
    node = _node()
    if not node:
        print("panelkit create needs Node.js 20 or newer (it builds the dashboard and runs the Firebase and", file=sys.stderr)
        print("Vercel tools). Install it from https://nodejs.org and run this again.", file=sys.stderr)
        return 1
    return subprocess.call([node, str(SETUP_SCRIPT), *args])


def get(site: str, type_id: str, api_url: str, entry_id: Optional[str], limit: Optional[int]) -> int:
    cms = PanelKit(site, api_url)
    try:
        if entry_id:
            data = cms.entry(type_id, entry_id)
        else:
            kinds = {t["id"]: t["kind"] for t in cms.types()}
            if type_id not in kinds:
                print(f"No content type {type_id!r}. Types: {', '.join(sorted(kinds)) or 'none'}", file=sys.stderr)
                return 1
            data = cms.single(type_id) if kinds[type_id] == "single" else cms.collection(type_id, limit=limit)["data"]
    except PanelKitError as e:
        print(f"Error: {e.message}", file=sys.stderr)
        return 1
    print(json.dumps(data, indent=2, ensure_ascii=False))
    return 0 if data is not None else 1


def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    # Everything after "create" goes to the setup script untouched (it has its own --help).
    if argv and argv[0] == "create":
        return create(argv[1:])

    parser = argparse.ArgumentParser(prog="panelkit", description="PanelKit headless CMS")
    parser.add_argument("-v", "--version", action="version", version=f"panelkit-cms {__version__}")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("create", help="set up PanelKit on your own Firebase + Vercel (run `panelkit create --help`)")
    g = sub.add_parser("get", help="print a site's published content as JSON")
    g.add_argument("site", help="site ID")
    g.add_argument("type", help="content type ID, e.g. news")
    g.add_argument("entry", nargs="?", help="one item's ID (collections only)")
    g.add_argument("--api", default=os.environ.get("PANELKIT_API_URL"), help="PanelKit address (or set PANELKIT_API_URL)")
    g.add_argument("--limit", type=int, help="how many items (collections)")
    ns = parser.parse_args(argv)

    if ns.command == "get":
        if not ns.api:
            parser.error("give --api https://your-panelkit.example.com or set PANELKIT_API_URL")
        return get(ns.site, ns.type, ns.api, ns.entry, ns.limit)
    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
