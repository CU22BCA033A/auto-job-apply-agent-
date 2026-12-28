from pypdf import PdfReader

from jobagent import answers, match, resume, sources


def job(**kw):
    return {"id": 1, "title": "SOC Analyst", "company": "Acme", "location": "Bengaluru, India",
            "description": "Freshers welcome. Splunk, Python and Kubernetes.", **kw}


def test_good_job(profile):
    got = match.analyse(job(), profile)
    assert got["blockers"] == [] and got["score"] >= 70
    assert {"Splunk", "Python"} <= set(got["matched"]) and "Kubernetes" in got["missing"]


def test_blockers(profile):
    def why(**kw):
        return " ".join(match.analyse(job(**kw), profile)["blockers"])
    assert "Senior" in why(title="Senior SOC Analyst")
    assert "Senior" in why(title="SOC Analyst II")
    assert "5+ years" in why(description="Needs 5+ years of experience in security")
    assert "5+ years" in why(description="1 year experience in SQL, minimum 5-8 years of security experience")
    assert "Location" in why(location="Remote, USA only")
    assert "Location" in why(location="London")
    assert "avoid" in why(company="BadCo India")
    assert why(description="1-3 years of experience in security") == ""
    assert "2+ years" in why(description="2-4 years of experience in security")
    assert "title" in why(title="Sales Executive")
    assert "3 LPA" in why(description="Pay 2-3 LPA")
    assert why(description="Over 20 years of experience as a company. 0-2 years experience.") == ""


def test_all_india_and_remote_words(profile):
    profile["preferences"]["locations"] = ["Remote", "Anywhere in India"]
    assert match.analyse(job(location="Pune"), profile)["blockers"] == []
    assert match.analyse(job(location="Remote, USA"), profile)["blockers"]


def test_scam_warning(profile):
    assert match.analyse(job(description="Pay a registration fee"), profile)["warnings"]


def test_resume_is_ordered_and_adds_nothing(profile):
    posting = job(description="Nmap, Splunk and Kubernetes")
    got = match.analyse(posting, profile)
    path = resume.make(profile, posting, got["matched"])
    reader = PdfReader(path)
    text = " ".join(" ".join(p.extract_text() for p in reader.pages).split())
    assert len(reader.pages) == 1
    assert "Kubernetes" not in text
    assert text.index("Scanner") < text.index("Shop")
    assert text.index("Watched Splunk") < text.index("Wrote reports")
    assert path.name == "Asha_Rao_Acme_SOC_Analyst_1.pdf"


def test_answers(profile):
    assert answers.find("First Name *", profile) == "Asha"
    assert answers.find("Father's name", profile) == ""
    assert answers.find("Company name", profile) == ""
    assert answers.find("Willing to relocate to Pune?", profile).startswith("Yes")
    assert answers.find("Are you legally authorized to work in India?", profile) == "Yes"
    assert answers.find("Are you authorized to work in the United States?", profile) == ""
    assert answers.find("Are you authorized to work in the US?", profile) == ""
    assert answers.find("Are you not willing to relocate?", profile) == ""
    assert answers.choose("Yes, anywhere in India", ["Yes", "No"]) == 0
    assert answers.choose("No", ["Yes", "No", "Not sure"]) == 1
    assert answers.choose("8", ["18", "80"]) is None


def test_job_page_and_boards():
    page = ('<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"SOC &amp; IR",'
            '"hiringOrganization":{"name":"Acme"},"jobLocation":{"address":{"addressLocality":"Pune"}},'
            '"description":"&lt;p&gt;Use Splunk&lt;/p&gt;"}]}</script>')
    got = sources.parse_job_page("https://x.example/1", page)
    assert (got["title"], got["company"], got["location"], got["description"]) == ("SOC & IR", "Acme", "Pune", "Use Splunk")
    assert sources.board_from_url("https://job-boards.greenhouse.io/cloudsek/jobs/1") == ("greenhouse", "cloudsek")
    assert sources.board_from_url("https://boards.greenhouse.io/embed/job_app?for=acme&token=1") == ("greenhouse", "acme")
    assert sources.board_from_url("https://example.com/jobs/1") is None


def test_feeds(monkeypatch):
    replies = {
        "greenhouse": {"jobs": [{"absolute_url": "https://g/1", "title": "A", "location": {"name": "Pune"},
                                 "content": "&lt;p&gt;Hi&lt;/p&gt;", "updated_at": "2026-12-01T10:00:00Z"}]},
        "lever": [{"hostedUrl": "https://l/1", "text": "B", "categories": {"location": "Pune"},
                   "descriptionPlain": "Hi", "createdAt": 1796083200000, "workplaceType": "remote"}],
        "ashby": {"jobs": [{"jobUrl": "https://a/1", "title": "C", "location": "Pune", "isRemote": True,
                            "descriptionPlain": "Hi", "publishedAt": "2026-12-01"}]},
    }
    monkeypatch.setattr(sources, "_get", lambda url, **kw: next(v for k, v in replies.items() if k in url))
    assert sources.greenhouse("x")[0]["description"] == "Hi"
    got = sources.lever("x")[0]
    assert got["location"] == "Remote, Pune" and got["posted"].startswith("2026-1")
    assert sources.ashby("x")[0]["location"] == "Remote, Pune"
