"""Play history: order, final mix, artwork, and never touching saved mixes.

    python tests/test_history.py
"""

import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import web_gui_app as gui  # noqa: E402
from src.history import KEEP, PlayHistory  # noqa: E402


def song(k, **kw):
    return {"track_id": k, "track_name": f"Song {k}", "artist_name": "A", "genres": ["Jazz"], "album_art": "", **kw}


def main() -> int:
    failures = []

    def check(name, ok):
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
        if not ok:
            failures.append(name)

    with tempfile.TemporaryDirectory() as tmp:
        h = PlayHistory(Path(tmp) / "history.db")
        h.started(song("a"), {"g": 1}, {"s": 1})
        h.started(song("b"), {"g": 2}, {"s": 1})
        check("newest first", [s["key"] for s in h.recent()] == ["b", "a"])
        h.ended("a", {"g": 9}, {"s": 2}, (b"png", "image/png"))
        a = h.recent()[1]
        check("keeps the mix it ended on", a["eq"] == {"g": 9} and a["mix"] == {"s": 2})
        check("artwork survives", h.art("a") == (b"png", "image/png") and a["art_url"] == "/api/art/a")
        h.started(song("a"), {"g": 3}, {"s": 1})
        a = h.recent()[0]
        check("a replay moves to the front, once", a["key"] == "a" and a["plays"] == 2 and len(h.recent()) == 2)
        check("a replay keeps its cover", a["art_url"] == "/api/art/a" and h.art("a")[0] == b"png")
        check("missing artwork is empty", h.art("zzz") == (None, ""))
        for i in range(KEEP + 5):
            h.started(song(f"n{i}"), {}, {})
        check("old songs are dropped", len(h.recent(1000)) == KEEP)

        # Through the app: a heard song is remembered, but not as a saved mix.
        gui.PROJECT_ROOT = Path(tmp)
        gui.history = PlayHistory(Path(tmp) / "app.db")
        gui.smtc_source = None
        with gui.state_lock:
            gui.app_state["current_track"] = {**song("c" * 16), "placeholder": False}
        gui._remember_track("c" * 16)
        gui._autosave_previous_track("c" * 16)
        check("the app remembers a played song", [s["key"] for s in gui.history.recent()] == ["c" * 16])
        check("an unedited song is not saved as your mix", not (Path(tmp) / "data" / "songs.db").exists())
        gui._remember_track("d" * 16)
        check("a stale track id is ignored", len(gui.history.recent()) == 1)
        r = gui.app.test_client().get("/api/history").get_json()
        check("the endpoint lists it", r["songs"][0]["name"].startswith("Song c"))

    print("ALL PASS" if not failures else f"{len(failures)} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
