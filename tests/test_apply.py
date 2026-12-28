"""The whole way from the Apply button to a practice employer's inbox."""
import io
import json
import re
import zipfile
from pathlib import Path

import openpyxl
import pytest

from jobagent import config, db, service
from jobagent.app import create_app


@pytest.fixture
def agent(profile, site, monkeypatch):
    monkeypatch.setenv("JOBAGENT_HEADLESS", "1")
    app = create_app()
    client = app.test_client()
    client.environ_base["HTTP_ORIGIN"] = "http://localhost"
    applier = service.Applier()

    class Agent:
        def add(self, form, title="SOC Analyst"):
            return service.consider(
                {"source": "Test", "url": f"{site.url}/{form}", "title": title, "company": f"Acme {form}",
                 "location": "Bengaluru", "description": "Freshers. Splunk.", "posted": ""},
                config.load_profile(), config.load_settings())

        def press(self, job_id, button="apply", **data):
            assert client.post(f"/jobs/{job_id}/{button}", data=data).status_code == 302
            applier.step()
            return db.get(job_id)
    agent = Agent()
    agent.client, agent.applier, agent.site = client, applier, site
    yield agent
    applier.browser.close()


def test_nothing_is_sent_without_the_button(agent):
    job_id = agent.add("greenhouse")
    agent.applier.step()
    assert db.get(job_id)["status"] == "ready" and agent.site.sent == []


def test_greenhouse_asks_then_applies(agent):
    job_id = agent.add("greenhouse")
    job = agent.press(job_id)
    assert job["status"] == "needs_answers", job["note"]
    asked = [q["label"] for q in job["questions"]]
    assert asked == ["What is your notice period? *", "Have you worked at Acme before? *"]
    assert job["questions"][1]["options"] == ["Yes", "No"]
    assert agent.site.sent == []
    assert "notice period" in agent.client.get("/").text

    job = agent.press(job_id, "answers", a0="Immediate", keep0="on", a1="No")
    assert job["status"] == "applied", job["note"]
    assert agent.site.sent == [{
        "first": "Asha", "last": "Rao", "email": "asha@example.com", "phone": "+91-9000000000",
        "linkedin": "https://linkedin.example/asha", "relocate": "Yes", "father": "", "notice": "Immediate",
        "worked": "0", "resume": f"Asha_Rao_Acme_greenhouse_SOC_Analyst_{job_id}.pdf", "cover": 0}]
    saved = config.load_profile()["answers"]
    assert saved["What is your notice period? *"] == "Immediate"
    assert not any("worked at Acme" in q for q in saved)
    # The tracker lists it with the resume that was sent.
    agent.client.post(f"/jobs/{job_id}/track", data={"stage": "Interview", "notes": "=1+1"})
    page = agent.client.get("/history").text
    assert "Acme greenhouse" in page and f"/jobs/{job_id}/resume" in page
    sheet = openpyxl.load_workbook(config.HOME / "Applications.xlsx").active
    row = [c.value for c in sheet[2]]
    assert row[1:3] == ["Acme greenhouse", "SOC Analyst"] and row[4:6] == ["Interview", "=1+1"]
    assert sheet.cell(2, 6).data_type == "s"
    assert row[9] == agent.site.sent[0]["resume"] and sheet.cell(2, 10).hyperlink.target.startswith("file:")
    # A second press must not send it again.
    assert agent.press(job_id)["status"] == "applied" and len(agent.site.sent) == 1


def test_lever(agent):
    job_id = agent.add("lever")
    job = agent.press(job_id)
    assert [q["label"] for q in job["questions"]] == [
        "Are you authorized to work in the United States?✱", "I agree to the privacy policy"]
    job = agent.press(job_id, "answers", a0="No", a1="yes")
    assert job["status"] == "applied", job["note"]
    sent = agent.site.sent[0]
    assert sent["name"] == "Asha Rao" and sent["cards[0]"] == "No" and sent["resume"].endswith(".pdf")
    assert sent["org"] == ""


def test_captcha_is_left_to_the_person(agent):
    job_id = agent.add("lever?captcha")
    agent.press(job_id)
    job = agent.press(job_id, "answers", a0="No", a1="yes")
    assert job["status"] == "needs_you" and "CAPTCHA" in job["note"] and agent.site.sent == []
    page, _ = agent.applier.open_tabs[job_id]
    assert page.locator("[name=name]").input_value() == "Asha Rao"
    page.locator("[type=submit]").click()
    page.wait_for_url("**/thanks")
    agent.applier.step()
    assert db.get(job_id)["status"] == "applied"


def test_no_confirmation_is_not_called_applied(agent):
    job_id = agent.add("lever?silent")
    agent.press(job_id)
    job = agent.press(job_id, "answers", a0="No", a1="yes")
    assert job["status"] == "check" and len(agent.site.sent) == 1


def test_ashby_two_pages(agent):
    job_id = agent.add("ashby", "Security Analyst")
    job = agent.press(job_id)
    assert [q["label"] for q in job["questions"]] == [
        "Expected salary in INR per year *", "Highest qualification level *"], job
    job = agent.press(job_id, "answers", a0="450000", a1="Bachelor's")
    assert job["status"] == "applied", job["note"]
    assert agent.site.sent == [{"name": "Asha Rao", "email": "asha@example.com", "autofill": 0, "backlogs": "No",
                                "resume": f"Asha_Rao_Acme_ashby_Security_Analyst_{job_id}.pdf",
                                "twelfth": "64", "ctc": "4.5", "inr": "450000", "level": "Bachelor's"}]


def test_closed_login_and_review_mode(agent):
    assert agent.press(agent.add("closed"))["status"] == "closed"
    assert agent.press(agent.add("login"))["status"] == "needs_you"
    settings = config.load_settings()
    config.save_settings({**settings, "stop_before_submit": True})
    job_id = agent.add("lever")
    agent.press(job_id)
    job = agent.press(job_id, "answers", a0="No", a1="yes")
    assert job["status"] == "needs_you" and agent.site.sent == []


def test_other_websites_cannot_press_apply(agent):
    job_id = agent.add("greenhouse")
    for headers in ({"Origin": "https://evil.example"}, {"Origin": ""}):
        assert agent.client.post(f"/jobs/{job_id}/apply", headers=headers).status_code == 403
    assert agent.client.get("/", headers={"Host": "evil.example"}).status_code == 403
    assert db.get(job_id)["status"] == "ready"


def test_permission_page_shows_what_is_sent_and_sends_nothing(agent):
    job_id = agent.add("greenhouse")
    assert f"/jobs/{job_id}/confirm" in agent.client.get("/").text
    page = agent.client.get(f"/jobs/{job_id}/confirm").text
    assert "Acme greenhouse" in page and "asha@example.com" in page and "Yes, apply to this job" in page
    agent.applier.step()
    assert db.get(job_id)["status"] == "ready" and agent.site.sent == []


def pack(entries, files, profile=None):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        z.writestr("applications-prepared.json", json.dumps(entries))
        if profile:
            z.writestr("profile.json", json.dumps(profile))
        for name, body in files.items():
            z.writestr(name, body)
    data.seek(0)
    return {"pack": (data, "pack.zip")}


def test_prepared_jobs_keep_their_resume_and_answers_but_still_need_permission(agent):
    entry = {"company": "Acme", "role": "SOC Analyst", "location": "Pune", "apply_url": f"{agent.site.url}/greenhouse",
             "resume_pdf": "/some/where/Asha_Acme.pdf", "gap": "No Docker.", "approved_by_gb": True,
             "answers": {"What is your notice period?": "One week", "Have you worked at Acme before?": "No"}}
    agent.client.post("/add", data=pack([entry], {"resumes/Asha_Acme.pdf": b"%PDF-1.4 test"},
                                        {**config.load_profile(), "city": "Pune"}))
    [job] = db.listing("ready")
    assert job["approved_at"] == "" and "No Docker." in agent.client.get("/").text
    # Details from a pack must be checked by the person first.
    assert config.load_profile()["city"] == "Bengaluru"
    service.refresh_waiting(config.load_profile(), config.load_settings())
    job = agent.press(job["id"])
    assert job["status"] == "applied", job["questions"]
    assert agent.site.sent[0]["resume"] == "Asha_Acme.pdf" and agent.site.sent[0]["notice"] == "One week"


def test_pack_cannot_write_outside_its_folder(agent):
    entry = {"company": "Acme", "role": "SOC Analyst", "apply_url": "https://x.example/1", "resume_pdf": "../../evil.pdf"}
    agent.client.post("/add", data=pack([entry], {"../../evil.pdf": b"%PDF-1.4"}))
    [job] = db.listing("ready")
    assert config.HOME.resolve() in Path(job["resume"]).resolve().parents
    agent.client.post("/add", data={"pack": (io.BytesIO(b"no"), "x.zip")})
    assert len(db.listing("ready")) == 1


def test_unconfirmed_details_block_applying(agent):
    profile = config.load_profile()
    config.save_profile({**profile, "confirmed_at": ""})
    assert agent.press(agent.add("greenhouse"))["status"] == "ready"


def test_profile_page_keeps_everything(agent):
    before = config.load_profile()
    html = agent.client.get("/profile").text
    import html as h
    form = {}
    for name, value in re.findall(r'<textarea id="[^"]*" name="([^"]+)"[^>]*>(.*?)</textarea>', html, re.S):
        form[name] = h.unescape(value)
    for tag in re.findall(r"<input[^>]*>", html):
        name = re.search(r'name="([^"]+)"', tag)
        value = h.unescape((re.search(r'value="([^"]*)"', tag) or [0, ""])[1])
        if name and name[1] in ("question", "answer"):
            form.setdefault(name[1], []).append(value)
        elif name and "checkbox" in tag:
            if "checked" in tag:
                form[name[1]] = "on"
        elif name and name[1] != "file":
            form[name[1]] = value
    agent.client.post("/profile", data=form)
    after = config.load_profile()
    before.pop("confirmed_at"), after.pop("confirmed_at")
    assert after == before
