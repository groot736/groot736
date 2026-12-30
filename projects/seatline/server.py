"""Run the local workshop box office with Python's standard library."""
import argparse
import json
import re
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from booking import Ledger, Problem

WEB = Path(__file__).with_name("web")
FILES = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
         "/style.css": ("style.css", "text/css")}


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, mime="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in FILES:
            name, mime = FILES[self.path]
            return self.send(200, (WEB / name).read_bytes(), mime)
        self.api(False)

    def do_POST(self):
        self.api(True)

    def api(self, write):
        try:
            if self.headers.get("Host") not in self.server.hosts:
                raise Problem(403, "Use the local server address")
            origin = self.headers.get("Origin")
            if origin and origin != "http://" + self.headers["Host"]:
                raise Problem(403, "Different origin")
            token = self.headers.get("X-Reservation")
            if token is not None and not re.fullmatch("[a-f0-9]{32}", token):
                raise Problem(400, "Invalid token format")
            if not write and self.path == "/api/seats":
                return self.send(200, self.server.ledger.snapshot(token))
            if not write or self.path not in ("/api/hold", "/api/confirm", "/api/release"):
                raise Problem(404, "Unknown resource")
            if self.headers.get_content_type() != "application/json":
                raise Problem(415, "Expected application/json")
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 2048:
                raise Problem(400, "Invalid request length")
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise Problem(400, "Expected a JSON object")
            result = self.server.ledger.change(self.path[5:], token, body.get("seats"))
            self.send(200, result)
        except Problem as error:
            self.send(error.status, {"error": str(error)})
        except (ValueError, RecursionError):
            self.send(400, {"error": "Invalid request"})
        except sqlite3.OperationalError:
            self.send(503, {"error": "Storage unavailable. Please retry."})


def make_server(port, db):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.hosts = {f"{host}:{server.server_port}" for host in ("127.0.0.1", "localhost")}
    server.ledger = Ledger(db)
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--db", default="seatline.sqlite3")
    parser.add_argument("--demo", action="store_true", help="Start with sample bookings in a temporary database")
    args = parser.parse_args()
    import tempfile
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "demo.sqlite3" if args.demo else args.db
        with make_server(args.port, path) as server:
            if args.demo:
                for i, group in enumerate(["A4 A5 A6", "B1 B2", "B8 B9", "C3", "C7 C8", "D6", "E4 E5", "F1 F2 F3"]):
                    key = f"sample-{i}"
                    server.ledger.change("hold", key, group.split())
                    server.ledger.change("confirm", key)
            print(f"Seatline is listening at http://127.0.0.1:{server.server_port}", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
