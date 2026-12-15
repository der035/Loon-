"""Loopback telemetry collector and local SQLite CLI."""
import argparse
import hmac
import json
import os
import re
import sqlite3
import time
from http.client import HTTPConnection
from collections import deque
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

STATE = Path(os.environ.get("YT_TELEMETRY_STATE", Path.home() / ".local/state/yt-telemetry"))
RETENTION = 7 * 86400
MAX_ROWS = 20000
CHOICES = {
    "stage": "request response caption batch api settlement probe budget selftest cron_check",
    "mode": "observe single dual",
    "format": "srv3 other",
    "kind": "asr manual unknown",
    "requested": "google deepseek",
    "actual": "google deepseek cache original",
    "reason": "none timeout transport dns tls proxy http auth rate_limit parse config budget budget_unconfigured budget_invalid budget_unsupported_model budget_estimate budget_pilot budget_day budget_month budget_store budget_hour budget_unavailable unsupported internal",
    "method": "get post",
    "endpoint": "translate.googleapis.com translate.google.com",
    "redirect_host": "translate.googleapis.com translate.google.com www.google.com google.com accounts.google.com consent.google.com sorry.google.com other missing",
    "redirect_path": "/ /m /translate_a/single /sorry /sorry/ /sorry/index other missing",
    "redirect_kind": "translation verification consent login other missing",
    "gate": "active inactive armed",
}
NUMBERS = set(("status elapsed_ms batches cues translated failed cache_hits asr_events asr_append asr_timed "
               "deduplicated segments pen_refs prompt_tokens completion_tokens "
               "cached_tokens cost_microusd cost_microcny remaining_microcny queued_items").split())
FLAGS = {"selftest", "chinese", "matched", "auto_translate", "auto_cc", "style", "timeline", "strict", "style_probe", "asr_rebuild", "native_track"}
VERSION = re.compile(r"[0-9]{1,4}(?:\.[0-9]{1,4}){0,2}")
MODELS = {"deepseek-v4.1-flash-1214", "deepseek-flash", "deepseek-v4-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner"}
REPORTS = {
    "errors": ("reason", "reason IS NOT NULL AND reason != 'none'"),
    "engines": ("actual, count(*) AS events", "actual IS NOT NULL", "actual"),
    "performance": ("avg(elapsed_ms) AS avg_ms, sum(translated) AS translated, sum(cues) AS cues", "stage='caption'"),
    "usage": ("model, sum(prompt_tokens) AS input, sum(cached_tokens) AS cached, "
              "sum(completion_tokens) AS output, sum(cost_microusd) AS estimated_peak_microusd, sum(cost_microcny) AS settled_microcny",
              "stage IN ('batch','settlement') AND actual='deepseek'", "model"),
    "captions": ("sum(asr_events) AS asr, sum(deduplicated) AS deduplicated, sum(segments) AS segments",
                 "stage='caption'"),
    "style": ("style, pen_refs, count(*) AS events", "stage='caption'", "style, pen_refs"),
    "auto": ("auto_translate, auto_cc, count(*) AS events", "stage='response'", "auto_translate, auto_cc"),
}


def valid(event):
    if not isinstance(event, dict) or not isinstance(event.get("trace"), str):
        return False
    if not re.fullmatch(r"[0-9a-f]{32}", event["trace"]) or "stage" not in event:
        return False
    if not all(key in event for key in ("version", "algorithm")):
        return False
    for key, value in event.items():
        if key == "trace":
            continue
        if key == "event_id" and isinstance(value, str) and re.fullmatch(r"[0-9a-f]{32}", value):
            continue
        if key == "occurred_ms" and type(value) is int and 1_600_000_000_000 <= value < 4_000_000_000_000:
            continue
        if key in CHOICES and isinstance(value, str) and value in CHOICES[key].split():
            continue
        if key in NUMBERS and type(value) is int and 0 <= value <= 10**9:
            continue
        if key in FLAGS and type(value) is bool:
            continue
        if key in {"version", "algorithm"} and isinstance(value, str) and VERSION.fullmatch(value):
            continue
        if key in {"model", "provider_model"} and isinstance(value, str) and value in MODELS:
            continue
        return False
    return True


def collect(token):
    database = sqlite3.connect(STATE / "events.sqlite")
    database.execute("PRAGMA secure_delete=ON")
    database.execute("PRAGMA auto_vacuum=FULL")
    database.execute("CREATE TABLE IF NOT EXISTS event (id INTEGER PRIMARY KEY, received INTEGER, data TEXT)")
    database.execute("CREATE INDEX IF NOT EXISTS event_received ON event(received)")
    database.execute("CREATE UNIQUE INDEX IF NOT EXISTS event_id_unique "
                     "ON event(json_extract(data, '$.event_id')) "
                     "WHERE json_extract(data, '$.event_id') IS NOT NULL")
    accepted = deque()

    def prune():
        with database:
            database.execute("DELETE FROM event WHERE received < ?", (int(time.time()) - RETENTION,))
            database.execute("DELETE FROM event WHERE id <= COALESCE("
                             "(SELECT id FROM event ORDER BY id DESC LIMIT 1 OFFSET ?), 0)", (MAX_ROWS,))

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, status):
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            self.reply(204 if self.path == "/healthz" else 404)

        def do_POST(self):
            if self.path != "/v1/events":
                return self.reply(404)
            header = self.headers.get("Authorization", "").encode("utf-8")
            if not hmac.compare_digest(header, b"Bearer " + token):
                return self.reply(401)
            now = time.monotonic()
            while accepted and accepted[0] <= now - 60:
                accepted.popleft()
            if len(accepted) >= 120:
                return self.reply(429)
            accepted.append(now)
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 4096 or self.headers.get("Transfer-Encoding"):
                    return self.reply(413)
                events = json.loads(self.rfile.read(length))
                if not isinstance(events, list) or not 1 <= len(events) <= 12 or not all(map(valid, events)):
                    return self.reply(400)
            except (ValueError, TimeoutError, RecursionError):
                return self.reply(400)
            with database:
                inserted = database.executemany("INSERT OR IGNORE INTO event(received, data) VALUES (?, ?)",
                                     ((int(time.time()), json.dumps(event)) for event in events)).rowcount
            try:
                self.reply(204)
            finally:
                try:
                    if inserted:
                        (STATE / "share" / "pending").touch()
                except OSError:
                    pass

    class Collector(HTTPServer):
        def get_request(self):
            connection, address = super().get_request()
            connection.settimeout(0.5)
            return connection, address

        def service_actions(self):
            if time.monotonic() >= self.next_cleanup:
                prune()
                self.next_cleanup = time.monotonic() + 60

    prune()
    with Collector(("127.0.0.1", 18943), Handler) as server:
        server.next_cleanup = time.monotonic() + 60
        server.serve_forever()


def report(command, trace, limit, since=None, version="3.0.12"):
    if command == "status":
        connection = HTTPConnection("127.0.0.1", 18943, timeout=0.5)
        try:
            connection.request("GET", "/healthz")
            healthy = connection.getresponse().status == 204
        except OSError:
            healthy = False
        finally:
            connection.close()
        print(json.dumps({"healthy": healthy, "database": (STATE / "events.sqlite").is_file()}))
        if not (STATE / "events.sqlite").is_file():
            return
    db = sqlite3.connect((STATE / "events.sqlite").as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    if command == "session":
        if since is None:
            since = int(time.time()) - 1800
        sql = """SELECT received, data FROM event
                 WHERE received >= ? AND json_extract(data, '$.version') = ?
                 ORDER BY id DESC LIMIT ?"""
        traces = {}
        for row in reversed(db.execute(sql, (since, version, limit)).fetchall()):
            event = json.loads(row["data"])
            run = traces.setdefault(event["trace"], {"trace": event["trace"], "events": []})
            event["received"] = row["received"]
            run["events"].append(event)
            if event["stage"] == "caption" and event.get("cues"):
                run["coverage_percent"] = round(100 * event.get("translated", 0) / event["cues"], 1)
        for run in traces.values():
            print(json.dumps(run))
        return
    if command in REPORTS:
        select, where, *group = REPORTS[command]
        columns = set(CHOICES) | NUMBERS | FLAGS | {"model"}
        fields = ", ".join(f"json_extract(data, '$.{key}') AS {key}" for key in sorted(columns))
        sql = f"SELECT {select} FROM (SELECT received, {fields} FROM event) WHERE {where} AND received >= ?"
        if command == "errors":
            sql = sql.replace("SELECT reason FROM", "SELECT reason, count(*) AS events FROM", 1)
            group = ["reason"]
        if group:
            sql += " GROUP BY " + group[0]
        for row in db.execute(sql, (int(time.time()) - RETENTION,)):
            print(json.dumps(dict(row)))
        return
    where = " WHERE json_extract(data, '$.trace') = ?" if command == "trace" else ""
    args = (trace, limit) if where else (1 if command == "status" else limit,)
    order = "ASC" if where else "DESC"
    rows = db.execute(f"SELECT received, data FROM event{where} ORDER BY id {order} LIMIT ?", args)
    for row in rows:
        print(json.dumps({"received": row["received"], **json.loads(row["data"])}))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["serve", "status", "latest", "trace", "session", *REPORTS])
    parser.add_argument("trace", nargs="?")
    parser.add_argument("--limit", type=int, choices=range(1, 501), default=20, metavar="1..500")
    parser.add_argument("--since", type=int, metavar="UNIX_SECONDS")
    parser.add_argument("--version", default="3.0.12")
    args = parser.parse_args()
    os.umask(0o077)
    if args.command == "serve":
        token = (STATE / "write-token").read_bytes().strip()
        if not re.fullmatch(rb"[0-9a-f]{64}", token):
            parser.error("write-token must be a 32-byte hexadecimal secret")
        collect(token)
    else:
        if args.command == "trace" and not args.trace:
            parser.error("trace requires an ID")
        report(args.command, args.trace, args.limit, args.since, args.version)


if __name__ == "__main__":
    main()
