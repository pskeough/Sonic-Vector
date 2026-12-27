"""Genres and styles for a song from a local Discogs index. No network, no account.

Built by tools/build_genre_index.py from the monthly Discogs masters dump (CC0).
"""

import logging
import re
import sqlite3
import threading
import unicodedata
from pathlib import Path
from typing import List

logger = logging.getLogger(__name__)

DEFAULT_PATH = Path(__file__).resolve().parents[2] / "data" / "genre_index.db"

# "Deluxe Edition", "2011 Remaster" and so on: streaming services append these
# to album names and Discogs masters never carry them.
_EDITION = re.compile(
    r"\s*[\(\[][^\)\]]*\b(deluxe|remaster(ed)?|edition|expanded|anniversary|version|"
    r"bonus|explicit|reissue|mono|stereo|mix)\b[^\)\]]*[\)\]]"
    r"|\s+-\s+(single|ep|.*\bremaster(ed)?\b.*|.*\bedition\b.*)$", re.I)
_CREDIT_SPLIT = re.compile(
    r"\s*(?:,|;|/|&|\+|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|\bvs\.?)\s*", re.I)


def key(text: str) -> str:
    """Fold case, accents and punctuation so spellings from two catalogues meet."""
    text = unicodedata.normalize("NFKD", text.casefold().replace("&", " and "))
    text = "".join(c if c.isalnum() else " " for c in text if not unicodedata.combining(c))
    words = text.split()
    if len(words) > 1 and words[0] == "the":
        words = words[1:]
    return " ".join(words)


def album_key(text: str) -> str:
    return key(_EDITION.sub("", text)) or key(text)


class GenreIndex:
    def __init__(self, path=DEFAULT_PATH):
        self.path = Path(path)
        self._lock = threading.Lock()
        self._db = None
        if self.path.exists():
            self._db = sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True,
                                       check_same_thread=False)
        else:
            logger.warning("No genre index at %s. Build it with: "
                           "python tools/build_genre_index.py <masters.xml.gz>", self.path)

    @property
    def enabled(self) -> bool:
        return self._db is not None

    def _get(self, sql: str, args) -> List[str]:
        with self._lock:
            row = self._db.execute(sql, args).fetchone()
        return row[0].split("|") if row else []

    def lookup(self, artist: str, album: str = "") -> List[str]:
        """Album styles when the album is known, otherwise the artist's usual ones."""
        if not self.enabled or not artist:
            return []
        # The whole credit first: "Simon & Garfunkel" is one act, not two.
        names = [key(artist)]
        for part in _CREDIT_SPLIT.split(artist):
            k = key(part)
            if k and k not in names:
                names.append(k)
        if album:
            title = album_key(album)
            for name in names:
                hit = self._get("SELECT tags FROM album WHERE artist=? AND title=?", (name, title))
                if hit:
                    return hit
        for name in names:
            hit = self._get("SELECT tags FROM artist WHERE artist=?", (name,))
            if hit:
                return hit
        return []
