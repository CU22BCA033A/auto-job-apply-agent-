"""The dashboard on http://127.0.0.1:8765, where you approve each application."""
import io
import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

import requests
from flask import Flask, abort, flash, jsonify, redirect, render_template, request, send_file, url_for

from . import config, db, service, sources, starter, tracker
from .profile_text import (blocks_to_text, lines, skills_to_text, split, text_to_blocks, text_to_skills)

EXPERIENCE = ["title", "company", "location", "start", "end"]
PROJECTS = ["name", "link"]
EDUCATION = ["degree", "school", "location", "start", "end", "score"]
BUSY = ("queued", "applying")
ATTENTION = ("needs_answers", "needs_you", "check", "failed")


def create_app(searcher=None) -> Flask:
    app = Flask(__name__)
    app.secret_key = os.urandom(32)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
    db.init()

    @app.before_request
    def only_this_computer():
        # Another website open in your browser must not be able to press Apply.
        if urlparse(f"//{request.host}").hostname not in ("127.0.0.1", "localhost"):
            abort(403)
        if request.method == "POST":
            origin = request.headers.get("Origin") or ""
            if urlparse(origin).netloc != request.host:
                abort(403)

    @app.context_processor
    def shared():
        counts = db.counts()
        return {"counts": counts, "attention": sum(counts.get(s, 0) for s in ATTENTION),
                "busy": sum(counts.get(s, 0) for s in BUSY),
                "missing": config.missing_details(config.load_profile())}

    def job_or_404(job_id):
        return db.get(job_id) or abort(404)

    @app.get("/")
    def home():
        return render_template("jobs.html", tab="ready", jobs=db.listing("ready"),
                               active=db.listing(*BUSY, *ATTENTION, order="updated_at DESC"),
                               last=searcher.last if searcher else {}, searching=bool(searcher and searcher.busy))

    @app.get("/history")
    def history():
        return render_template("history.html", tab="history",
                               applied=db.listing("applied", order="applied_at DESC", limit=2000), stages=tracker.STAGES,
                               other=db.listing("low_match", "skipped", "closed", order="updated_at DESC", limit=100))

    @app.get("/api/status")
    def status():
        counts = db.counts()
        with db.connect() as con:
            mark = con.execute("SELECT COALESCE(MAX(updated_at),''), COUNT(*) FROM jobs").fetchone()
        return jsonify(ready=counts.get("ready", 0), attention=sum(counts.get(s, 0) for s in ATTENTION),
                       mark=f"{mark[0]} {mark[1]} {bool(searcher and searcher.busy)}")

    # One job

    @app.get("/jobs/<int:job_id>/confirm")
    def confirm(job_id):
        job = job_or_404(job_id)
        if job["status"] not in ("ready", *ATTENTION):
            return redirect(url_for("home"))
        return render_template("confirm.html", tab="ready", job=job, p=config.load_profile(),
                               review=config.load_settings()["stop_before_submit"])

    @app.post("/jobs/<int:job_id>/apply")
    def approve(job_id):
        job = job_or_404(job_id)
        if missing := config.missing_details(config.load_profile()):
            flash("Before I can apply, I need " + ", ".join(missing) + ".")
            return redirect(url_for("profile"))
        if not job["resume"] or not Path(job["resume"]).is_file():
            service.prepare_resume(job_id, config.load_profile())
        db.move(job_id, ("ready", *ATTENTION), "queued", approved_at=db.now(), note="")
        return redirect(url_for("home"))

    @app.post("/jobs/<int:job_id>/answers")
    def answer(job_id):
        job, own = job_or_404(job_id), {}
        profile, everywhere = config.load_profile(), False
        for i, question in enumerate(job["questions"]):
            value = "; ".join(v.strip() for v in request.form.getlist(f"a{i}") if v.strip())
            if not value:
                continue
            own[question["label"]] = value
            if request.form.get(f"keep{i}"):
                profile["answers"][question["label"]] = value
                everywhere = True
        if everywhere:
            config.save_profile(profile)
        db.update(job_id, answers={**job["answers"], **own})
        # You approved this job already, and these answers were all it waited for.
        db.move(job_id, ("needs_answers",), "queued", note="")
        return redirect(url_for("home"))

    @app.post("/jobs/<int:job_id>/done")
    def done(job_id):
        job_or_404(job_id)
        db.move(job_id, ("ready", *ATTENTION), "applied", applied_at=db.now(),
                note="You marked this as applied.")
        tracker.save()
        return redirect(url_for("home"))

    @app.post("/jobs/<int:job_id>/skip")
    def skip(job_id):
        job_or_404(job_id)
        db.move(job_id, ("ready", "queued", *ATTENTION), "skipped", note="You skipped this job.")
        return redirect(url_for("home"))

    @app.post("/jobs/<int:job_id>/restore")
    def restore(job_id):
        job_or_404(job_id)
        if db.move(job_id, ("skipped", "low_match", "closed"), "ready", note=""):
            service.prepare_resume(job_id, config.load_profile())
        return redirect(url_for("home"))

    @app.get("/jobs/<int:job_id>/resume")
    def resume_file(job_id):
        path = Path(job_or_404(job_id)["resume"] or "missing")
        return send_file(path, mimetype="application/pdf") if path.is_file() else abort(404)

    @app.post("/jobs/<int:job_id>/track")
    def track(job_id):
        job_or_404(job_id)
        stage = request.form.get("stage")
        if stage not in tracker.STAGES:
            abort(400)
        db.update(job_id, stage=stage, notes=request.form.get("notes", "").strip())
        tracker.save()
        flash("Saved.")
        return redirect(url_for("history") + f"#job{job_id}")

    @app.get("/applications.xlsx")
    def spreadsheet():
        return send_file(io.BytesIO(tracker.workbook()), as_attachment=True, download_name="Applications.xlsx",
                         mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    # Finding jobs

    @app.post("/search")
    def search():
        if searcher:
            searcher.wake.set()
        flash("Searching now. New jobs appear here in a few minutes.")
        return redirect(url_for("home"))

    @app.post("/add")
    def add():
        form, profile, settings = request.form, config.load_profile(), config.load_settings()
        pack = request.files.get("pack")
        if pack and pack.filename:
            try:
                added, total = starter.load(pack.stream)
            except starter.BadPack as err:
                flash(str(err))
            else:
                flash(f"Added {added} of {total} prepared jobs. Each one waits for your permission.")
            return redirect(url_for("home"))
        upload = request.files.get("shortlist")
        if upload and upload.filename:
            rows = sources.read_csv(upload.read().decode("utf-8", "replace"))
            added = 0
            for row in rows:
                try:
                    page = sources.fetch_job_page(row["url"])
                    if len(page["description"]) > len(row["description"]):
                        row["description"] = page["description"]
                except requests.RequestException:
                    pass  # The site refuses programs. The shortlist's own text will do.
                added += bool(service.consider(row, profile, settings, chosen=True))
                _learn_board(row["url"])
            flash(f"Added {added} of {len(rows)} jobs from the file. The rest were already known.")
            return redirect(url_for("home"))
        url = form.get("url", "").strip()
        if urlparse(url).scheme not in ("http", "https"):
            flash("Please paste the full link of the job, starting with https://")
            return redirect(url_for("home"))
        job = {"source": "Added by you", "url": url, "title": "", "company": "", "location": "",
               "description": "", "posted": ""}
        try:
            job.update(sources.fetch_job_page(url))
        except requests.RequestException:
            pass
        for name in ("title", "company", "location", "description"):
            if form.get(name, "").strip():
                job[name] = form[name].strip()
        if not job["title"] or not job["company"]:
            flash("I could not read that page by itself. Please also fill in the job title and company, "
                  "and paste the description.")
            return redirect(url_for("home"))
        _learn_board(url)
        flash("Added." if service.consider(job, profile, settings, chosen=True) else "You already have this job.")
        return redirect(url_for("home"))

    # Your details

    @app.route("/profile", methods=["GET", "POST"])
    def profile():
        p = config.load_profile()
        if request.method == "POST":
            _read_profile_form(p, request.form)
            p["confirmed_at"] = db.now()
            config.save_profile(p)
            service.refresh_waiting(p, config.load_settings())
            left = config.missing_details(p)
            flash("Saved." + (f" Still missing: {', '.join(left)}." if left else " The agent can apply for you now."))
            return redirect(url_for("profile"))
        if not p["preferences"]["roles"]:
            p["preferences"]["roles"] = config.STARTER_ROLES
        if not p["preferences"]["locations"]:
            p["preferences"]["locations"] = config.STARTER_LOCATIONS
        return render_template(
            "profile.html", tab="profile", p=p, skills=skills_to_text(p["skills"]),
            experience=blocks_to_text(p["experience"], EXPERIENCE), projects=blocks_to_text(p["projects"], PROJECTS),
            education=blocks_to_text(p["education"], EDUCATION), folder=config.folder("resumes"))

    @app.post("/profile/import")
    def import_profile():
        upload = request.files.get("file")
        try:
            data = json.loads(upload.read().decode("utf-8")) if upload else None
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            flash("That file is not a profile.json file.")
            return redirect(url_for("profile"))
        data.pop("confirmed_at", None)
        config.save_profile(data)
        flash("Details loaded. Please read them through and press Save.")
        return redirect(url_for("profile"))

    @app.route("/settings", methods=["GET", "POST"])
    def settings():
        s = config.load_settings()
        if request.method == "POST":
            f = request.form
            s["search_every_hours"] = min(168, max(1, f.get("search_every_hours", 6, type=int)))
            s["min_score"] = min(100, max(0, f.get("min_score", 50, type=int)))
            s["stop_before_submit"] = bool(f.get("stop_before_submit"))
            s["adzuna_app_id"], s["adzuna_app_key"] = f["adzuna_app_id"].strip(), f["adzuna_app_key"].strip()
            for kind in s["boards"]:
                s["boards"][kind] = split(f.get(f"boards_{kind}", ""))
            s["boards_off"] = split(f.get("boards_off", ""))
            config.save_settings(s)
            service.refresh_waiting(config.load_profile(), s)
            flash("Saved.")
            return redirect(url_for("settings"))
        return render_template("settings.html", tab="settings", s=s, last=searcher.last if searcher else {},
                               folder=config.HOME)

    @app.post("/open-folder")
    def open_folder():
        folder = str(config.folder("resumes"))
        if sys.platform == "win32":
            os.startfile(folder)
        else:
            subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", folder])
        return redirect(request.referrer or url_for("home"))

    return app


def _learn_board(url: str) -> None:
    if found := sources.board_from_url(url):
        settings = config.load_settings()
        kind, board = found
        if board.lower() not in [b.lower() for b in settings["boards"][kind]]:
            settings["boards"][kind].append(board)
            config.save_settings(settings)


def _read_profile_form(p: dict, f) -> None:
    for name in ("first_name", "last_name", "email", "phone", "city", "state", "country", "headline", "summary"):
        p[name] = " ".join(f.get(name, "").split())
    p["links"] = {name: f.get(name, "").strip() for name in ("linkedin", "github", "portfolio")}
    p["skills"] = text_to_skills(f.get("skills", ""))
    p["experience"] = text_to_blocks(f.get("experience", ""), EXPERIENCE)
    p["projects"] = text_to_blocks(f.get("projects", ""), PROJECTS)
    p["education"] = text_to_blocks(f.get("education", ""), EDUCATION, extras=False)
    p["certifications"] = lines(f.get("certifications", ""))
    p["preferences"] = {
        "roles": lines(f.get("roles", "")), "locations": lines(f.get("locations", "")),
        "remote": bool(f.get("remote")), "internships": bool(f.get("internships")),
        "prefer_full_time": bool(f.get("prefer_full_time")),
        "max_experience_years": f.get("max_experience_years", 1, type=int),
        "min_salary_lpa": f.get("min_salary_lpa", None, type=float),
        "avoid_companies": lines(f.get("avoid_companies", "")),
    }
    questions, values = f.getlist("question"), f.getlist("answer")
    p["answers"] = {q.strip(): a.strip() for q, a in zip(questions, values) if q.strip()}
