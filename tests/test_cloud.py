"""The cloud browser, against the practice employer."""
import json

import pytest

from jobagent import cloud

DETAILS = {"Name": "Asha Example", "Email": "asha@example.com", "Phone": "+91 9000000000", "City": "Pune, Maharashtra",
           "LinkedIn": "https://linkedin.com/in/example"}


@pytest.fixture
def job(tmp_path, site):
    (tmp_path / "cv.pdf").write_bytes(b"%PDF-1.4 example")

    def make(form, **more):
        path = tmp_path / "job.json"
        path.write_text(json.dumps({"url": f"{site.url}/{form}", "details": DETAILS, "answers": {},
                                    "resume": str(tmp_path / "cv.pdf"), **more}))
        return str(path)
    return make


def test_looking_sends_nothing(job, site):
    out = cloud.main(job("lever"), send=False)
    assert out["status"] == "form found" and out["submit_button"] and out["resume_field"]
    assert site.sent == []


def test_no_approval_no_application(job, site):
    assert cloud.main(job("lever"), send=True)["status"] == "failed"
    assert site.sent == []


def test_asks_for_what_it_does_not_know_and_sends_nothing(job, site):
    out = cloud.main(job("greenhouse", approved_at="2026-01-01"), send=True)
    assert out["status"] == "needs_answers" and out["questions"]
    assert site.sent == []


def test_sends_once_every_answer_is_there(job, site):
    path = job("greenhouse", approved_at="2026-01-01")
    asked = cloud.main(path, send=True)["questions"]
    known = {q["label"]: q["options"][0] if q["options"] else "Yes" for q in asked}
    out = cloud.main(job("greenhouse", approved_at="2026-01-01", answers=known), send=True)
    print(asked, out)
    assert out["status"] == "applied" and len(site.sent) == 1


def test_a_sign_in_page_needs_the_owner(job, site):
    assert cloud.main(job("login", approved_at="2026-01-01"), send=True)["status"] == "needs_you"
    assert site.sent == []


def test_goes_straight_to_the_form():
    lever = "https://jobs.lever.co/acme/259f5f18-c69e-4dc6-97d4-6740a2c882bb"
    assert cloud.apply.direct(lever) == lever + "/apply"
    assert cloud.apply.direct("https://apply.workable.com/acme/j/79BDD471DA/") == "https://apply.workable.com/acme/j/79BDD471DA/apply/"
    assert cloud.apply.direct("https://job-boards.greenhouse.io/acme/jobs/1") == "https://job-boards.greenhouse.io/acme/jobs/1"


def test_a_place_the_site_guessed_is_not_taken_as_an_answer(tmp_path):
    from playwright.sync_api import sync_playwright
    import os
    html = """<label>Email<input type=email required></label><label>Preferred location<input required value="San Francisco"></label>
      <label>Address<input required value="San Francisco"></label><label>Phone<input required></label><label>CV<input type=file required></label>"""
    custom = os.environ.get("JOBAGENT_BROWSER")
    with sync_playwright() as play:
        browser = play.chromium.launch(**({"executable_path": custom} if custom else {}))
        page = browser.new_page()
        page.set_content(html)
        ask = cloud.apply._fill_page(page.main_frame, page.evaluate(cloud.apply.SCAN), cloud._profile(DETAILS), {})
        address = page.get_by_label("Address").input_value()
        browser.close()
    assert [q["label"] for q in ask] == ["Preferred location"] and address == "Pune, Maharashtra"


def test_a_picture_captcha_goes_to_the_owner(job, site, monkeypatch):
    monkeypatch.setattr(cloud.apply, "_fill_page", lambda *a: [{"label": "Captcha", "type": "text", "options": [], "tried": ""}])
    out = cloud.main(job("lever", approved_at="2026-01-01"), send=True)
    assert out["status"] == "needs_you" and "CAPTCHA" in out["note"] and site.sent == []
