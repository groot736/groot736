"""Single-event reservation ledger. Each operation owns a short transaction."""
import sqlite3
import time
import uuid
from contextlib import contextmanager

ROWS = "ABCDEF"
SEATS = tuple(f"{row}{number}" for row in ROWS for number in range(1, 11))
LIMIT = 4
TTL = 120


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Ledger:
    def __init__(self, path, clock=time.time):
        self.path, self.clock = path, clock
        with self.connection() as db:
            db.executescript("""
                PRAGMA journal_mode = WAL;
                CREATE TABLE IF NOT EXISTS reservations (
                    token TEXT PRIMARY KEY,
                    seats TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('held','booked','expired','released')),
                    expires INTEGER NOT NULL,
                    reference TEXT UNIQUE
                );
                CREATE INDEX IF NOT EXISTS due ON reservations(status, expires);
                CREATE TABLE IF NOT EXISTS claims (
                    seat TEXT PRIMARY KEY,
                    token TEXT NOT NULL REFERENCES reservations(token)
                );
                CREATE INDEX IF NOT EXISTS owner ON claims(token);
            """)

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        try:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            with db:
                yield db
        finally:
            db.close()

    @contextmanager
    def write(self):
        with self.connection() as db:
            # Wait for the writer lock BEFORE sampling time or checking availability.
            db.execute("BEGIN IMMEDIATE")
            now = int(self.clock())
            db.execute("""DELETE FROM claims WHERE token IN
                          (SELECT token FROM reservations WHERE status='held' AND expires<=?)""",
                       (now,))
            db.execute("""UPDATE reservations SET status='expired'
                          WHERE status='held' AND expires<=?""", (now,))
            yield db, now

    @staticmethod
    def _find(db, token):
        return db.execute("SELECT * FROM reservations WHERE token=?", (token,)).fetchone()

    @staticmethod
    def _describe(row, now):
        status = row["status"]
        if status == "held" and row["expires"] <= now:
            status = "expired"
        return dict(status=status, seats=row["seats"].split(","),
                    expires=row["expires"] if status == "held" else None,
                    reference=row["reference"])

    def snapshot(self, token=None):
        with self.connection() as db:
            db.execute("BEGIN")
            now = int(self.clock())
            rows = db.execute("""SELECT seat, status FROM claims JOIN reservations USING(token)
                                 WHERE status='booked' OR (status='held' AND expires>?)""", (now,))
            occupied = dict(rows)
            mine = self._find(db, token) if token else None
            return dict(now=now, limit=LIMIT, ttl=TTL,
                        seats={s: occupied.get(s, "free") for s in SEATS},
                        mine=self._describe(mine, now) if mine else None)

    def change(self, action, token, seats=None):
        if action not in ("hold", "confirm", "release"):
            raise Problem(404, "Unknown action")
        if not isinstance(token, str) or not token:
            raise Problem(400, "A reservation token is required")
        if action == "hold":
            if (not isinstance(seats, list) or not 1 <= len(seats) <= LIMIT
                    or any(s not in SEATS for s in seats) or len(set(seats)) != len(seats)):
                raise Problem(400, f"Choose 1 to {LIMIT} distinct seats")
            request = ",".join(sorted(seats))
        with self.write() as (db, now):
            row = self._find(db, token)
            if action == "hold":
                if row and row["seats"] != request:
                    raise Problem(409, "This token already identifies a different selection")
                if not row:
                    db.execute("INSERT INTO reservations VALUES (?,?,'held',?,NULL)",
                               (token, request, now + TTL))
                    try:
                        db.executemany("INSERT INTO claims VALUES (?,?)", [(s, token) for s in seats])
                    except sqlite3.IntegrityError as error:
                        # Raising out of the context rolls back every seat in this batch.
                        raise Problem(409, "A seat was just taken. Please review your selection.") from error
            elif not row:
                raise Problem(404, "Reservation not found")
            elif row["status"] == "held":
                if action == "confirm":
                    reference = "SL-" + uuid.uuid4().hex[:12].upper()
                    db.execute("UPDATE reservations SET status='booked', reference=? WHERE token=?",
                               (reference, token))
                else:
                    db.execute("DELETE FROM claims WHERE token=?", (token,))
                    db.execute("UPDATE reservations SET status='released' WHERE token=?", (token,))
            elif row["status"] != {"confirm": "booked", "release": "released"}[action]:
                raise Problem(409, "This reservation is " + row["status"])
            return self._describe(self._find(db, token), now)
