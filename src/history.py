"""Songs that have been played, with their artwork and the EQ they ended on.

Feeds the turntable view's record crate. Local only. Kept apart from songs.db
on purpose: that table is recalled as the listener's own mix, so writing the
engine's output there would freeze it onto every song ever heard.
"""

import json
import logging
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import List, Optional, Tuple

logger = logging.getLogger(__name__)

KEEP = 200                     # artwork is stored inline, so cap the file
MAX_ART_BYTES = 2_000_000


class PlayHistory:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS plays(
                key TEXT PRIMARY KEY, name TEXT NOT NULL, artist TEXT, album TEXT,
                genres TEXT, art_url TEXT, art BLOB, art_type TEXT,
                eq TEXT, mix TEXT, plays INTEGER DEFAULT 1, last_played REAL)""")

    def _connect(self):
        return sqlite3.connect(self.path, timeout=5)

    def started(self, track: dict, eq: dict, mix: dict) -> None:
        """A song came on: add it, or move it back to the front of the crate."""
        with closing(self._connect()) as db, db:
            db.execute("""INSERT INTO plays(key,name,artist,album,genres,art_url,eq,mix,last_played)
                VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET
                album=excluded.album, genres=excluded.genres, eq=excluded.eq, mix=excluded.mix,
                art_url=CASE WHEN excluded.art_url!='' THEN excluded.art_url ELSE art_url END,
                plays=plays+1, last_played=excluded.last_played""",
                       (track["track_id"], track["track_name"], track.get("artist_name", ""),
                        track.get("album_name", ""), json.dumps(track.get("genres", [])),
                        track.get("album_art", ""), json.dumps(eq), json.dumps(mix), time.time()))
            db.execute("""DELETE FROM plays WHERE key NOT IN
                (SELECT key FROM plays ORDER BY last_played DESC LIMIT ?)""", (KEEP,))

    def ended(self, key: str, eq: dict, mix: dict, art: Tuple[Optional[bytes], str] = (None, "")) -> None:
        """The song is over: keep the mix it finished on, and its cover."""
        data, kind = art
        with closing(self._connect()) as db, db:
            db.execute("UPDATE plays SET eq=?, mix=? WHERE key=?", (json.dumps(eq), json.dumps(mix), key))
            if data and len(data) <= MAX_ART_BYTES:
                db.execute("UPDATE plays SET art=?, art_type=?, art_url=? WHERE key=?",
                           (data, kind, f"/api/art/{key}", key))

    def recent(self, limit: int = 24) -> List[dict]:
        with closing(self._connect()) as db:
            rows = db.execute("""SELECT key,name,artist,album,genres,art_url,eq,mix,plays,last_played
                FROM plays ORDER BY last_played DESC LIMIT ?""", (limit,)).fetchall()
        names = ("key", "name", "artist", "album", "genres", "art_url", "eq", "mix", "plays", "last_played")
        out = [dict(zip(names, r)) for r in rows]
        for r in out:
            for k in ("genres", "eq", "mix"):
                r[k] = json.loads(r[k])
        return out

    def art(self, key: str) -> Tuple[Optional[bytes], str]:
        with closing(self._connect()) as db:
            row = db.execute("SELECT art, art_type FROM plays WHERE key=?", (key,)).fetchone()
        return (row[0], row[1] or "image/png") if row and row[0] else (None, "")
