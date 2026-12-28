"""The two loops that run all the time: one searches, one applies what you approved."""
import json
import logging
import threading
import time
import webbrowser
from datetime import datetime, timedelta
from pathlib import Path

from playwright.sync_api import Error

from . import apply, config, db, match, resume, sources, tracker

log = logging.getLogger("jobagent")


def consider(job: dict, profile: dict, settings: dict, chosen: bool = False) -> int | None:
    """Check one job and store it, with its resume when it suits you.

    `chosen` is for jobs you added yourself: they are always shown.
    """
    analysis = match.analyse(job, profile)
    good = not analysis["blockers"] and analysis["score"] >= settings["min_score"]
    if not good and not chosen and not match.title_fit(job["title"], profile["preferences"]["roles"]
                                                       or config.STARTER_ROLES) >= 0.34:
        return None  # Not your field at all, so not even kept in the skipped list.
    job_id = db.add({**job, "score": analysis["score"], "analysis": analysis,
                     "status": "ready" if good or chosen else "low_match"})
    if job_id and (good or chosen):
        prepare_resume(job_id, profile)
    return job_id


def prepare_resume(job_id: int, profile: dict) -> None:
    job = db.get(job_id)
    if job["resume_fixed"] and Path(job["resume"]).is_file():
        return  # Written for this job already, so it is not replaced.
    old = Path(job["resume"]) if job["resume"] else None
    path = resume.make(profile, job, job["analysis"]["matched"])
    if old and old != path:
        old.unlink(missing_ok=True)
    db.update(job_id, resume=str(path))


def refresh_waiting(profile: dict, settings: dict) -> None:
    """After a profile change, score the waiting jobs and make their resumes again."""
    for job in db.listing("ready", "low_match", limit=5000):
        analysis = match.analyse(job, profile)
        good = not analysis["blockers"] and analysis["score"] >= settings["min_score"]
        keep = job["source"] in ("Shortlist", "Added by you", "Prepared")
        db.update(job["id"], score=analysis["score"], analysis=analysis,
                  status="ready" if good or keep else "low_match")
        if good or keep:
            prepare_resume(job["id"], profile)


class Searcher(threading.Thread):
    def __init__(self, ask: bool = False):
        super().__init__(daemon=True, name="search")
        self.ask = ask  # open the dashboard when new jobs need your permission
        self.wake = threading.Event()
        self.busy = False
        self.state_file = config.folder() / "last_search.json"

    @property
    def last(self) -> dict:
        try:
            return json.loads(self.state_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def run(self):
        while True:
            hours = max(1, config.load_settings()["search_every_hours"])
            last = self.last.get("at")
            due = not last or datetime.now() - datetime.fromisoformat(last) >= timedelta(hours=hours)
            if due or self.wake.is_set():
                self.wake.clear()
                try:
                    self.search()
                except Exception:
                    log.exception("The search stopped early")
                    time.sleep(60)
            self.wake.wait(60)

    def search(self) -> dict:
        self.busy = True
        try:
            profile, settings = config.load_profile(), config.load_settings()
            roles = profile["preferences"]["roles"] or config.STARTER_ROLES
            jobs, report = sources.search_all(profile, settings,
                                              lambda title: match.title_fit(title, roles) >= 0.34)
            before = db.counts().get("ready", 0)
            for job in jobs:
                consider(job, profile, settings)
            gone = [r["source"] for r in report if r["error"] == "gone" and
                    r["source"].split("/")[0] in settings["boards"]]
            if gone:
                fresh = config.load_settings()
                fresh["boards_off"] = sorted({*fresh["boards_off"], *gone})
                config.save_settings(fresh)
            last = {"at": db.now(), "seen": len(jobs), "new": db.counts().get("ready", 0) - before,
                    "report": report}
            self.state_file.write_text(json.dumps(last), encoding="utf-8")
            if last["new"] > 0 and self.ask:
                # Without this the request could go unseen, as the agent starts without a window.
                webbrowser.open(f"http://127.0.0.1:{config.PORT}/")
            return last
        finally:
            self.busy = False


class Applier(threading.Thread):
    """Owns the browser. Applies only to jobs that you approved, one at a time."""

    def __init__(self):
        super().__init__(daemon=True, name="apply")
        self.browser = apply.Browser()
        self.open_tabs = {}  # job id -> (tab, its words when it was handed to you)

    def run(self):
        while True:
            try:
                self.step()
            except Exception:
                log.exception("The apply loop had an error")
            time.sleep(0.5 if self.open_tabs else 1.5)

    def step(self):
        self._watch_tabs()
        waiting = db.listing("queued", order="approved_at", limit=1)
        if waiting:
            self._apply(waiting[0])
        elif not self.open_tabs:
            self.browser.close()  # Its sign-ins are kept for the next time.

    def _apply(self, job):
        job_id = job["id"]
        if not job["approved_at"] or not db.move(job_id, ("queued",), "applying", note=""):
            return
        self._drop_tab(job_id)
        page = None
        try:
            page = self.browser.page()
            result, page = apply.run(
                page, job, config.load_profile(),
                approved=lambda: (db.get(job_id) or {}).get("status") == "applying",
                stop_before_submit=config.load_settings()["stop_before_submit"])
        except Error as err:
            log.warning("Applying to job %s failed: %s", job_id, err)
            result = apply.Result("check", "The browser stopped before I finished. The application may not have "
                                           "been sent: check the site or your email, then try again.")
        except Exception as err:
            log.exception("Applying to job %s failed", job_id)
            result = apply.Result("check", f"Something went wrong ({type(err).__name__}). Check the site or "
                                           "your email before trying again.")
        db.update(job_id, status=result.status, note=result.note, questions=result.questions,
                  applied_at=db.now() if result.status == "applied" else "")
        if result.status == "applied":
            tracker.save()
        if page and result.status in ("needs_you", "check"):
            try:
                self.open_tabs[job_id] = (page, apply._words(page))
                page.bring_to_front()
            except Error:
                pass
        elif page:
            self._close(page)

    def _watch_tabs(self):
        """Notice when you finish an application yourself in an open tab."""
        for job_id, (page, before) in list(self.open_tabs.items()):
            job = db.get(job_id)
            if not job or job["status"] not in ("needs_you", "check") or page.is_closed():
                self._drop_tab(job_id)
                continue
            try:
                page.wait_for_timeout(200)
                if apply.confirmed(page, before):
                    db.move(job_id, ("needs_you", "check"), "applied", applied_at=db.now(),
                            note="The site confirmed your application.")
                    tracker.save()
                    self._drop_tab(job_id)
            except Error:
                self._drop_tab(job_id)

    def _drop_tab(self, job_id):
        if job_id in self.open_tabs:
            self._close(self.open_tabs.pop(job_id)[0])

    @staticmethod
    def _close(page):
        try:
            page.close()
        except Error:
            pass
