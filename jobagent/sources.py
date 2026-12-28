"""Step 1: find jobs. Uses public job feeds only, never a site that forbids bots."""
import csv
import html
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import parse_qs, quote, urlparse

import requests

HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; personal-job-search/1.0)"}
TIMEOUT = 40


class BoardGone(Exception):
    """The company no longer has a job board at this address."""


class _Text(HTMLParser):
    BLOCKS = {"p", "br", "li", "div", "h1", "h2", "h3", "h4", "h5", "ul", "ol", "tr"}

    def __init__(self):
        super().__init__()
        self.parts, self.hidden = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.hidden += 1
        elif tag in self.BLOCKS:
            self.parts.append("\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.hidden = max(0, self.hidden - 1)
        elif tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def to_text(markup: str) -> str:
    if re.search(r"&lt;/?[a-z]", markup or ""):
        markup = html.unescape(markup)
    parser = _Text()
    parser.feed(markup or "")
    text = re.sub(r"[ \t\xa0]+", " ", "".join(parser.parts))
    return re.sub(r"\s*\n\s*", "\n", text).strip()


def _get(url: str, **params):
    res = requests.get(url, params=params, headers=HEADERS, timeout=TIMEOUT)
    if res.status_code == 404:
        raise BoardGone(url)
    res.raise_for_status()
    return res.json()


def _job(source, url, title, company, location="", description="", posted=""):
    return {"source": source, "url": url or "", "title": (title or "").strip(),
            "company": (company or "").strip(), "location": (location or "").strip(),
            "description": to_text(description), "posted": str(posted or "")[:10]}


# Company boards

def greenhouse(board):
    data = _get(f"https://boards-api.greenhouse.io/v1/boards/{quote(board)}/jobs", content="true")
    return [_job("Greenhouse", j["absolute_url"], j["title"], j.get("company_name") or board,
                 (j.get("location") or {}).get("name"), j.get("content"),
                 j.get("first_published") or j.get("updated_at"))
            for j in data.get("jobs", [])]


def lever(board):
    out = []
    for j in _get(f"https://api.lever.co/v0/postings/{quote(board)}", mode="json"):
        cats = j.get("categories") or {}
        places = cats.get("allLocations") or [cats.get("location") or ""]
        if j.get("workplaceType") == "remote":
            places = ["Remote", *places]
        lists = "\n".join(f"<h3>{x.get('text', '')}</h3>{x.get('content', '')}"
                          for x in j.get("lists") or [])
        text = "\n".join([j.get("description") or j.get("descriptionPlain") or "", lists,
                          j.get("additional") or j.get("additionalPlain") or ""])
        out.append(_job("Lever", j["hostedUrl"], j["text"], board, ", ".join(filter(None, places)),
                        text, _millis(j.get("createdAt"))))
    return out


def ashby(board):
    data = _get(f"https://api.ashbyhq.com/posting-api/job-board/{quote(board)}")
    out = []
    for j in data.get("jobs", []):
        if j.get("isListed") is False:
            continue
        places = [j.get("location") or ""] + [s.get("location") or "" for s in j.get("secondaryLocations") or []]
        if j.get("isRemote"):
            places.insert(0, "Remote")
        out.append(_job("Ashby", j["jobUrl"], j["title"], board, ", ".join(filter(None, places)),
                        j.get("descriptionHtml") or j.get("descriptionPlain"), j.get("publishedAt")))
    return out


def smartrecruiters(board, wanted=lambda title: True):
    base = f"https://api.smartrecruiters.com/v1/companies/{quote(board)}/postings"
    out = []
    for item in _get(base, country="in", limit=100).get("content", []):
        # The description needs one more request per job, so only for fitting titles.
        if not wanted(item["name"]):
            continue
        full = _get(f"{base}/{item['id']}")
        sections = (full.get("jobAd") or {}).get("sections") or {}
        text = "\n".join((s or {}).get("text") or "" for s in sections.values() if isinstance(s, dict))
        place = item.get("location") or {}
        where = ", ".join(filter(None, ["Remote" if place.get("remote") else "", place.get("city"), "India"]))
        out.append(_job("SmartRecruiters", f"https://jobs.smartrecruiters.com/{board}/{item['id']}",
                        item["name"], (item.get("company") or {}).get("name") or board, where, text,
                        item.get("releasedDate")))
    return out


# Job sites with an open feed

def himalayas(role):
    out = []
    for level in ("Entry-level", None):
        params = {"q": role, "country": "IN", "sort": "recent"}
        if level:
            params["seniority"] = level
        for j in _get("https://himalayas.app/jobs/api/search", **params).get("jobs", []):
            limits = [x if isinstance(x, str) else x.get("name", "") for x in j.get("locationRestrictions") or []]
            out.append(_job("Himalayas", j.get("applicationLink"), j.get("title"), j.get("companyName"),
                            "Remote, " + (", ".join(limits) or "Worldwide"), j.get("description"),
                            _millis(j.get("pubDate"))))
    return out


def remotive(role):
    data = _get("https://remotive.com/api/remote-jobs", search=role, limit=50)
    return [_job("Remotive", j["url"], j["title"], j["company_name"],
                 "Remote, " + (j.get("candidate_required_location") or "Worldwide"),
                 j.get("description"), j.get("publication_date")) for j in data.get("jobs", [])]


def jobicy(role):
    data = _get("https://jobicy.com/api/jobs", count=50, tag=role[:50])
    return [_job("Jobicy", j["url"], html.unescape(j["jobTitle"]), html.unescape(j["companyName"]),
                 "Remote, " + (j.get("jobGeo") or "Worldwide"), j.get("jobDescription"), j.get("pubDate"))
            for j in data.get("jobs", [])]


def adzuna(role, place, app_id, app_key):
    data = _get("https://api.adzuna.com/v1/api/jobs/in/search/1", app_id=app_id, app_key=app_key,
                what=role, where=place, results_per_page=50, max_days_old=14)
    return [_job("Adzuna", j["redirect_url"], to_text(j["title"]),
                 (j.get("company") or {}).get("display_name") or "Company not shown",
                 (j.get("location") or {}).get("display_name"), j.get("description"), j.get("created"))
            for j in data.get("results", [])]


def _millis(value) -> str:
    from datetime import datetime, timezone
    if not isinstance(value, (int, float)):
        return str(value or "")
    seconds = value / 1000 if value > 1e11 else value
    return datetime.fromtimestamp(seconds, timezone.utc).date().isoformat()


def search_all(profile: dict, settings: dict, wanted=lambda title: True):
    """Ask every source. Returns (jobs, report); one failing source never stops the rest."""
    from .config import STARTER_LOCATIONS, STARTER_ROLES
    prefs = profile["preferences"]
    roles = prefs["roles"] or STARTER_ROLES
    places = prefs["locations"] or STARTER_LOCATIONS
    tasks = []
    off = set(settings["boards_off"])
    fetchers = {"greenhouse": greenhouse, "lever": lever, "ashby": ashby,
                "smartrecruiters": lambda b: smartrecruiters(b, wanted)}
    for kind, boards in settings["boards"].items():
        for board in boards:
            if kind in fetchers and f"{kind}/{board}" not in off:
                tasks.append((f"{kind}/{board}", fetchers[kind], (board,)))
    if prefs["remote"]:
        for role in roles:
            tasks += [(f"himalayas/{role}", himalayas, (role,)),
                      (f"remotive/{role}", remotive, (role,)),
                      (f"jobicy/{role}", jobicy, (role,))]
    if settings["adzuna_app_id"] and settings["adzuna_app_key"]:
        for role in roles:
            for place in places:
                tasks.append((f"adzuna/{role}, {place}", adzuna,
                              (role, place, settings["adzuna_app_id"], settings["adzuna_app_key"])))

    def run(task):
        name, fetch, args = task
        try:
            jobs = [j for j in fetch(*args) if j["title"] and j["company"] and j["url"]]
            return jobs, {"source": name, "found": len(jobs), "error": ""}
        except BoardGone:
            return [], {"source": name, "found": 0, "error": "gone"}
        except requests.HTTPError as err:
            # The full message would show the address, and Adzuna's holds your key.
            return [], {"source": name, "found": 0, "error": f"answered {err.response.status_code}"}
        except Exception as err:  # a feed can change its format at any time
            return [], {"source": name, "found": 0, "error": type(err).__name__}

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(run, tasks))
    return [j for jobs, _ in results for j in jobs], [report for _, report in results]


# Jobs you add yourself

def board_from_url(url: str) -> tuple[str, str] | None:
    """Recognise a company board in a job link, so that it is searched from now on."""
    parts = urlparse(url)
    host = parts.hostname or ""
    path = [p for p in parts.path.split("/") if p]
    if host.endswith("greenhouse.io"):
        board = parse_qs(parts.query).get("for", [""])[0] or (path[0] if path and path[0] != "embed" else "")
        return ("greenhouse", board) if board else None
    for name, kind in (("jobs.lever.co", "lever"), ("jobs.ashbyhq.com", "ashby"),
                       ("jobs.smartrecruiters.com", "smartrecruiters")):
        if host == name and path:
            return kind, path[0]
    return None


def _find_posting(data):
    if isinstance(data, list):
        for item in data:
            if found := _find_posting(item):
                return found
    elif isinstance(data, dict):
        kind = data.get("@type")
        if kind == "JobPosting" or (isinstance(kind, list) and "JobPosting" in kind):
            return data
        return _find_posting(data.get("@graph"))
    return None


def parse_job_page(url: str, page: str) -> dict:
    """Read the job details that most career pages publish for Google Jobs."""
    for block in re.findall(r"<script[^>]*application/ld\+json[^>]*>(.*?)</script>", page, re.S | re.I):
        try:
            posting = _find_posting(json.loads(block, strict=False))
        except ValueError:
            continue
        if not posting:
            continue
        places = posting.get("jobLocation") or []
        names = []
        for place in places if isinstance(places, list) else [places]:
            address = place.get("address") if isinstance(place, dict) else None
            if isinstance(address, dict):
                names.append(address.get("addressLocality") or address.get("addressRegion") or "")
            elif isinstance(address, str):
                names.append(address)
        if posting.get("jobLocationType") == "TELECOMMUTE":
            names.insert(0, "Remote")
        org = posting.get("hiringOrganization")
        return _job("Added by you", url, html.unescape(posting.get("title") or ""),
                    org.get("name") if isinstance(org, dict) else org,
                    ", ".join(filter(None, names)), posting.get("description"), posting.get("datePosted"))
    title = re.search(r"<title[^>]*>(.*?)</title>", page, re.S | re.I)
    return _job("Added by you", url, html.unescape(title.group(1)) if title else "", "", "", page)


def fetch_job_page(url: str) -> dict:
    res = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    res.raise_for_status()
    return parse_job_page(url, res.text)


def read_csv(text: str) -> list[dict]:
    """A shortlist with the columns role, company, location and apply_url."""
    out = []
    for row in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        if row.get("apply_url") and row.get("role") and row.get("company"):
            notes = "\n".join(filter(None, [row.get("why_it_fits"), row.get("experience"),
                                           row.get("gap_or_risk")]))
            job = _job("Shortlist", row["apply_url"], row["role"], row["company"], row.get("location"))
            job["description"] = notes
            out.append(job)
    return out
