"""SQLite / SpatiaLite connection and schema initialization."""

from __future__ import annotations

from pathlib import Path
import sqlite3


def _try_load_spatialite(conn: sqlite3.Connection) -> bool:
    """Attempt to load mod_spatialite if installed on the host."""
    # ponytail: V1 uses built-in SQLite R-Tree + Python Haversine when mod_spatialite.dll
    # is absent on Windows; upgrade path is installing SpatiaLite and calling ST_Distance.
    try:
        conn.enable_load_extension(True)
        conn.load_extension("mod_spatialite")
        conn.enable_load_extension(False)
        return True
    except (sqlite3.OperationalError, AttributeError):
        try:
            conn.enable_load_extension(False)
        except (sqlite3.OperationalError, AttributeError):
            pass
        return False


def init_db(db_path: Path | str) -> sqlite3.Connection:
    """Initialize SQLite/SpatiaLite connection, load schema, and return connection."""
    db_str = str(db_path)
    if db_str != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(db_str, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    _try_load_spatialite(conn)

    schema_sql = Path(__file__).with_name("schema.sql").read_text(encoding="utf-8")
    conn.executescript(schema_sql)
    conn.commit()
    return conn
