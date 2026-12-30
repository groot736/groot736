import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from pathlib import Path

from booking import Ledger, Problem, TTL
from server import make_server


class LedgerTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "data.sqlite3"
        self.now = 10000
        self.ledger = Ledger(self.path, lambda: self.now)
        self.change = self.ledger.change

    def test_contention(self):
        participants = 24
        gate = threading.Barrier(participants, timeout=10)

        def attempt(index):
            gate.wait()
            try:
                return self.change("hold", str(index), ["D2"])["status"]
            except Problem as error:
                return error.status

        with ThreadPoolExecutor(participants) as workers:
            results = list(workers.map(attempt, range(participants)))
        self.assertEqual(results.count("held"), 1)
        self.assertEqual(results.count(409), participants - 1)

    def test_multi_seat_rollback(self):
        self.change("hold", "first", ["A2"])
        with self.assertRaises(Problem):
            self.change("hold", "other", ["A1", "A2"])
        view = self.ledger.snapshot("other")
        self.assertIsNone(view["mine"])
        self.assertEqual(view["seats"]["A1"], "free")

    def test_replay_does_not_extend_deadline(self):
        hold = self.change("hold", "key", ["A1", "A2"])
        self.now += 60
        self.assertEqual(hold, self.change("hold", "key", ["A2", "A1"]))
        with self.assertRaises(Problem):
            self.change("hold", "key", ["B1"])

    def test_expiry_reassignment_and_stale_confirm(self):
        self.change("hold", "old", ["A1"])
        self.now += TTL
        self.assertEqual(self.ledger.snapshot("old")["mine"]["status"], "expired")
        self.change("hold", "new", ["A1"])
        with self.assertRaises(Problem):
            self.change("confirm", "old")
        self.assertEqual(self.change("hold", "old", ["A1"])["status"], "expired")
        self.assertEqual(self.change("confirm", "new")["status"], "booked")

    def test_exact_deadline_rejects_confirmation(self):
        self.change("hold", "key", ["A1"])
        self.now += TTL
        with self.assertRaises(Problem):
            self.change("confirm", "key")
        self.assertEqual(self.ledger.snapshot()["seats"]["A1"], "free")

    def test_booking_survives_restart(self):
        self.change("hold", "key", ["C2"])
        first = self.change("confirm", "key")
        self.now += TTL * 2
        reopened = Ledger(self.path, lambda: self.now)
        self.assertEqual(reopened.change("confirm", "key"), first)
        with self.assertRaises(Problem):
            reopened.change("release", "key")
        self.assertEqual(reopened.snapshot()["seats"]["C2"], "booked")

    def test_release_is_idempotent(self):
        self.change("hold", "key", ["B4"])
        self.assertEqual(self.change("release", "key"), self.change("release", "key"))
        self.assertEqual(self.ledger.snapshot()["seats"]["B4"], "free")
        with self.assertRaises(Problem):
            self.change("confirm", "key")

    def test_foreign_token(self):
        self.change("hold", "first", ["A3"])
        for action in ["release", "confirm"]:
            with self.assertRaises(Problem):
                self.change(action, "other")
        self.assertIsNone(self.ledger.snapshot("other")["mine"])
        self.assertEqual(self.ledger.snapshot()["seats"]["A3"], "held")

    def test_invalid_selections(self):
        for seats in [None, [], ["A1", "A1"], "A3", [{}], ["Z4"], ["A1", "A2", "A3", "A4", "A5"]]:
            with self.subTest(seats=seats), self.assertRaises(Problem):
                self.change("hold", "key", seats)


class ApiTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.server = make_server(0, Path(temp.name) / "tests.sqlite3")
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever, args=(0.02,))
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)

    def call(self, path, status, body=None, key="a"*32, **extra):
        headers = {"Content-Type": "application/json", "X-Reservation": key, **extra}
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        self.addCleanup(conn.close)
        conn.request("GET" if body is None else "POST", path, body, headers)
        response = conn.getresponse()
        self.assertEqual(response.status, status)
        return json.load(response)

    def test_round_trip(self):
        data = '{"seats":["A1"]}'
        self.call("/api/hold", 200, data)
        self.call("/api/hold", 409, data, "b"*32)
        self.call("/api/confirm", 404, "{}", "b"*32)
        booked = self.call("/api/confirm", 200, "{}")
        self.assertTrue(booked["reference"].startswith("SL-"))
        self.assertEqual(booked, self.call("/api/seats", 200)["mine"])
        self.assertNotIn(booked["reference"], str(self.call("/api/seats", 200, key="c"*32)))

    def test_bad_requests(self):
        self.call("/api/hold", 400, "{")
        self.call("/api/hold", 400, "[]")
        self.call("/api/hold", 400, "{}", "bad")
        self.call("/api/hold", 403, "{}", Origin="https://wrong.example")
        self.call("/api/hold", 415, "{}", **{"Content-Type": "text/plain"})
        self.call("/seatline.sqlite3", 404)
