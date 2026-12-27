"""Build a tiny index from hand-made Discogs records and look songs up in it.

    python tests/test_genre_index.py
"""

import gzip
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src.metadata.genre_index import GenreIndex, album_key, key  # noqa: E402


def master(n, artists, title, genres, styles):
    a = "".join(f"<artist><id>{i}</id><name>{name}</name></artist>" for i, name in artists)
    g = "".join(f"<genre>{x}</genre>" for x in genres)
    s = "".join(f"<style>{x}</style>" for x in styles)
    return (f'<master id="{n}"><artists>{a}</artists><genres>{g}</genres><styles>{s}</styles>'
            f"<year>2000</year><title>{title}</title>"
            f"<videos><video><title>WRONG TITLE</title></video></videos></master>\n")


RECORDS = [
    master(1, [(1, "Nirvana (2)")], "Nevermind", ["Rock"], ["Grunge"]),
    master(2, [(1, "Nirvana (2)")], "In Utero", ["Rock"], ["Grunge"]),
    master(3, [(2, "Nirvana")], "Rainbow Chaser", ["Rock"], ["Psychedelic Rock"]),
    master(4, [(3, "Beyonc\u00e9")], "Lemonade", ["Funk / Soul"], ["Contemporary R&amp;B"]),
    master(5, [(4, "Simon &amp; Garfunkel")], "Bookends", ["Rock"], ["Folk Rock"]),
    master(6, [(5, "Various")], "Hits", ["Pop"], []),
    master(7, [(6, "The Beatles")], "Abbey Road", ["Rock"], ["Pop Rock"]),
]


def main() -> int:
    failures = []

    def check(name, got, want):
        ok = got == want
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + ("" if ok else f": {got!r}"))
        if not ok:
            failures.append(name)

    check("edition suffix is dropped", album_key("Abbey Road (2019 Remaster)"), "abbey road")
    check("a bracket that is part of the title stays", album_key("Songs (For You)"), "songs for you")
    check("accents and case fold", key("BEYONC\u00c9"), "beyonce")
    check("The The survives", key("The The"), "the")

    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / "m.xml.gz", Path(tmp) / "g.db"
        src.write_bytes(gzip.compress(("<masters>\n" + "".join(RECORDS) + "</masters>").encode()))
        subprocess.run([sys.executable, str(ROOT / "tools/build_genre_index.py"), str(src), str(out)],
                       check=True)
        ix = GenreIndex(out)
        check("album match", ix.lookup("Beyonce", "Lemonade (Deluxe Edition)"),
              ["Contemporary R&B", "Funk / Soul"])
        check("last record and leading The", ix.lookup("Beatles", "Abbey Road"), ["Pop Rock", "Rock"])
        check("duo with an ampersand", ix.lookup("Simon & Garfunkel", "?"), ["Folk Rock", "Rock"])
        check("guest credit falls back to the lead", ix.lookup("Beyonc\u00e9 feat. Nobody"),
              ["Contemporary R&B", "Funk / Soul"])
        check("namesakes are not mixed", "Psychedelic Rock" in ix.lookup("Nirvana"), False)
        check("Various is not an artist", ix.lookup("Various", "Hits"), [])
        check("unknown artist", ix.lookup("Nobody At All", "Nothing"), [])
        ix._db.close()
    check("missing index is empty", GenreIndex(Path("nope.db")).lookup("Nirvana"), [])
    print("ALL PASS" if not failures else f"{len(failures)} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
