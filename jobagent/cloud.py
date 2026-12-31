"""Fill in one application from a cloud browser, for the website in `web/`.

    python -m jobagent.cloud job.json            look only: nothing can leave the page
    python -m jobagent.cloud job.json --send     apply. Only for a job with an approval.

job.json is what the approval stored:
{"url": ..., "approved_at": ..., "details": {...}, "answers": {...}, "resume": "/path/file.pdf"}
Prints one JSON result, and saves a screenshot next to job.json.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

from . import answers, apply


def _profile(details: dict) -> dict:
    first, _, last = details.get("Name", "").rpartition(" ")
    city, _, state = details.get("City", "").partition(", ")
    return {"first_name": first, "last_name": last, "email": details.get("Email", ""),
            "phone": details.get("Phone", ""), "city": city, "state": state, "country": "India",
            "links": {k.lower(): details.get(k, "") for k in ("LinkedIn", "GitHub", "Portfolio")},
            "education": [], "answers": {}}


def look(page, job: dict, profile: dict) -> dict:
    """Open the form and try the answers, with every way of sending closed first."""
    page.goto(apply.direct(job["url"]), wait_until="domcontentloaded", timeout=60000)
    form = apply._open_form(page)
    if form is None:
        return {"status": "no form", "url": page.url, "title": page.title(), "text": apply._words(page)[:600]}
    form.context.route("**/*", lambda r: r.continue_() if r.request.method in ("GET", "HEAD", "OPTIONS") else r.abort())
    apply._decline_cookies(form)
    frame, fields = apply._forms(form)[0]
    ask = apply._fill_page(frame, fields, profile, job["answers"])
    return {"status": "form found", "url": form.url, "fields": len(fields), "not_known": ask,
            "resume_field": bool(apply._resume_field(fields)), "captcha": apply._captcha(form) or any(apply.PICTURE_CODE.search(q["label"]) for q in ask),
            "submit_button": bool(apply._button(frame, apply.SUBMIT)), "next_button": bool(apply._button(frame, apply.NEXT))}


def main(path: str, send: bool) -> dict:
    job = json.loads(Path(path).read_text(encoding="utf-8"))
    if send and not job.get("approved_at"):
        return {"status": "failed", "note": "Not sent: this job has no approval."}
    profile, blocked = _profile(job["details"]), set()
    with sync_playwright() as play:
        custom = os.environ.get("JOBAGENT_BROWSER")
        browser = play.chromium.launch(**({"executable_path": custom} if custom else {}))
        page = browser.new_context(viewport={"width": 1280, "height": 1600}, locale="en-IN").new_page()
        page.context.on("requestfailed", lambda r: blocked.add(r.url.split("/")[2]) if r.method == "GET" and "/" in r.url[8:] else None)
        try:
            if send:
                result, page = apply.run(page, job, profile, lambda: True)
                out = {"status": result.status, "note": result.note, "questions": result.questions, "url": page.url}
            else:
                out = look(page, job, profile)
        except Error as e:
            # After "submit" was pressed nobody can tell, so never report this as safe to repeat.
            out = {"status": "check" if send else "failed", "note": str(e).splitlines()[0]}
        try:
            (page.context.pages[-1]).screenshot(path=str(Path(path).with_suffix(".png")), full_page=True)
        except Error:
            pass
        browser.close()
    return {**out, "sites_not_reached": sorted(blocked)}


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1], "--send" in sys.argv[2:]), indent=1, ensure_ascii=False))
