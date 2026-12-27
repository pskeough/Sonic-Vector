"""Build data/genre_index.db from a Discogs masters dump.

    python tools/build_genre_index.py path/to/discogs_YYYYMMDD_masters.xml.gz [out.db]

Dumps are published monthly at https://data.discogs.com under CC0.
"""

import gzip
import html
import os
import re
import sqlite3
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src.metadata.genre_index import DEFAULT_PATH, album_key, key  # noqa: E402

SEP = b'<master id="'
ARTIST = re.compile(rb"<artist><id>(\d+)</id><name>(.*?)</name>", re.S)
GENRE = re.compile(rb"<genre>(.*?)</genre>", re.S)
STYLE = re.compile(rb"<style>(.*?)</style>", re.S)
TITLE = re.compile(rb"<title>(.*?)</title>", re.S)
# Discogs separates namesakes as "Nirvana (2)".
NAMESAKE = re.compile(r"\s*\(\d+\)$|\*$")
NOT_ARTISTS = {"various", "unknown artist", "no artist"}


def records(path):
    """Yield each master without its <videos>, which are most of the file."""
    tail = b""
    with gzip.open(path, "rb") as f:
        while block := f.read(8 << 20):
            parts = (tail + block).split(SEP)
            tail = parts.pop()
            for p in parts:
                yield p.split(b"<videos>", 1)[0]
    yield tail.split(b"<videos>", 1)[0]


def text(b: bytes) -> str:
    return html.unescape(b.decode("utf-8", "replace")).strip()


def main() -> int:
    src = Path(sys.argv[1])
    started = time.time()
    albums = {}
    by_artist = defaultdict(Counter)      # discogs artist id -> style counts
    masters = Counter()                   # discogs artist id -> number of masters
    ids_for = defaultdict(set)            # name key -> discogs artist ids
    seen = skipped = 0

    for rec in records(src):
        title, artists = TITLE.search(rec), ARTIST.findall(rec)
        if not artists:
            continue
        seen += 1
        # Styles first: they are the specific half ("Boom Bap" before "Hip Hop").
        tags = [text(t) for t in STYLE.findall(rec) + GENRE.findall(rec)]
        if not tags or not title:
            skipped += 1
            continue
        joined, t_key = "|".join(dict.fromkeys(tags)), album_key(text(title[1]))
        keys = []
        for aid, raw in artists:
            k = key(NAMESAKE.sub("", text(raw)))
            if not k or k in NOT_ARTISTS:
                continue
            keys.append(k)
            ids_for[k].add(aid)
            masters[aid] += 1
            by_artist[aid].update(tags)
        for k in dict.fromkeys(keys + ([" and ".join(keys)] if len(keys) > 1 else [])):
            albums.setdefault((k, t_key), joined)

    out = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_PATH
    out.parent.mkdir(exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.executescript("""PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
        CREATE TABLE album(artist TEXT, title TEXT, tags TEXT, PRIMARY KEY(artist,title)) WITHOUT ROWID;
        CREATE TABLE artist(artist TEXT PRIMARY KEY, tags TEXT) WITHOUT ROWID;
        CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT);""")
    db.executemany("INSERT INTO album VALUES(?,?,?)",
                   ((a, t, albums[a, t]) for a, t in sorted(albums)))

    def artist_rows():
        for k in sorted(ids_for):
            # Namesakes: keep the most-released act instead of mixing them.
            best = max(ids_for[k], key=lambda i: (masters[i], -int(i)))
            top = by_artist[best].most_common(8)
            yield k, "|".join(t for t, n in top if n >= top[0][1] * 0.2)

    db.executemany("INSERT INTO artist VALUES(?,?)", artist_rows())
    db.executemany("INSERT INTO meta VALUES(?,?)",
                   [("source", src.name), ("licence", "CC0, data.discogs.com"),
                    ("masters", str(seen))])
    db.commit()
    db.close()
    os.replace(tmp, out)
    print(f"{seen:,} masters ({skipped:,} without tags), {len(albums):,} album keys, "
          f"{len(ids_for):,} artists, {out.stat().st_size / 1e6:.0f} MB, "
          f"{time.time() - started:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
