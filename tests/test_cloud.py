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
