"""Job list and status history, in one SQLite file."""
import json
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from urllib.parse import urlparse

from . import config

# ready          waiting for you to press Apply
# queued         you pressed Apply
# applying       the form is being filled
# needs_answers  the form asks something your profile does not answer
# needs_you      the browser tab is open and waits for you (CAPTCHA, sign-in, final click)
# check          submitted, but the site showed no confirmation
# applied        the site confirmed it, or you said so
# skipped        you skipped it / low_match, closed: not worth your time
SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  url TEXT UNIQUE NOT NULL,
  dedupe TEXT NOT NULL,
  title TEXT NOT NULL, company TEXT NOT NULL, location TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', source TEXT NOT NULL,
  posted TEXT NOT NULL DEFAULT '', found_at TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0, analysis TEXT NOT NULL DEFAULT '{}',
  resume TEXT NOT NULL DEFAULT '', resume_fixed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', questions TEXT NOT NULL DEFAULT '[]',
  answers TEXT NOT NULL DEFAULT '{}',
  approved_at TEXT NOT NULL DEFAULT '', applied_at TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'Applied', notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS jobs_dedupe ON jobs(dedupe);
"""
JSON_FIELDS = ("analysis", "questions", "answers")


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


@contextmanager
def connect():
    con = sqlite3.connect(config.folder() / "jobs.db", timeout=30)
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def init() -> None:
    with connect() as con:
        con.execute("PRAGMA journal_mode=WAL")
        con.executescript(SCHEMA)
        if "resume_fixed" not in [c["name"] for c in con.execute("PRAGMA table_info(jobs)")]:
            con.execute("ALTER TABLE jobs ADD COLUMN resume_fixed INTEGER NOT NULL DEFAULT 0")
        # The program stopped in the middle of a form. It may have been sent, so
        # it is never retried without you.
        con.execute(
            "UPDATE jobs SET status='check', note=? WHERE status='applying'",
            ("The agent stopped while applying. Check your email for a confirmation first.",))
        con.execute(
            "UPDATE jobs SET note=? WHERE status='needs_you'",
            ("The browser tab was closed when the agent restarted. Press Try again.",))


def _row(row) -> dict:
    job = dict(row)
    for field in JSON_FIELDS:
        job[field] = json.loads(job[field])
    return job


def dedupe_key(company: str, title: str, location: str) -> str:
    return "|".join(re.sub(r"[^a-z0-9]+", " ", part.lower()).strip()
                    for part in (company, title, location))


def add(job: dict) -> int | None:
    """Store a job. Returns None when it is already known or its link is unusable."""
    if urlparse(job["url"]).scheme not in ("http", "https"):
        return None
    key = dedupe_key(job["company"], job["title"], job.get("location", ""))
    with connect() as con:
        if con.execute("SELECT 1 FROM jobs WHERE url=? OR dedupe=?", (job["url"], key)).fetchone():
            return None
        cur = con.execute(
            "INSERT INTO jobs(url,dedupe,title,company,location,description,source,posted,"
            "found_at,score,analysis,status,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (job["url"], key, job["title"], job["company"], job.get("location", ""),
             job.get("description", ""), job["source"], job.get("posted", ""), now(),
             job["score"], json.dumps(job["analysis"]), job["status"], now()))
        return cur.lastrowid


def get(job_id: int) -> dict | None:
    with connect() as con:
        row = con.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
    return _row(row) if row else None


def listing(*statuses: str, order: str = "score DESC, id DESC", limit: int = 200) -> list[dict]:
    marks = ",".join("?" * len(statuses))
    with connect() as con:
        rows = con.execute(
            f"SELECT * FROM jobs WHERE status IN ({marks}) ORDER BY {order} LIMIT ?",
            (*statuses, limit)).fetchall()
    return [_row(r) for r in rows]


def counts() -> dict:
    with connect() as con:
        return dict(con.execute("SELECT status, COUNT(*) FROM jobs GROUP BY status").fetchall())


def update(job_id: int, **fields) -> None:
    for name in JSON_FIELDS:
        if name in fields:
            fields[name] = json.dumps(fields[name], ensure_ascii=False)
    fields["updated_at"] = now()
    names = ", ".join(f"{name}=?" for name in fields)
    with connect() as con:
        con.execute(f"UPDATE jobs SET {names} WHERE id=?", (*fields.values(), job_id))


def move(job_id: int, allowed: tuple[str, ...], status: str, **fields) -> bool:
    """Change status only from an allowed one, so that a double click does nothing."""
    fields = {"status": status, "updated_at": now(), **fields}
    names = ", ".join(f"{name}=?" for name in fields)
    marks = ",".join("?" * len(allowed))
    with connect() as con:
        cur = con.execute(f"UPDATE jobs SET {names} WHERE id=? AND status IN ({marks})",
                          (*fields.values(), job_id, *allowed))
        return cur.rowcount == 1
