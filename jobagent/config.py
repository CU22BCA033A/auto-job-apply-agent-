"""Where the agent keeps its data. Everything lives outside the repository."""
import json
import os
from pathlib import Path

HOME = Path(os.environ.get("JOBAGENT_HOME") or Path.home() / "JobAgent")
PORT = int(os.environ.get("JOBAGENT_PORT", "8765"))

EMPTY_PROFILE = {
    "first_name": "", "last_name": "", "email": "", "phone": "",
    "city": "", "state": "", "country": "India",
    "links": {"linkedin": "", "github": "", "portfolio": ""},
    "headline": "", "summary": "",
    "education": [], "skills": {}, "experience": [], "projects": [],
    "certifications": [],
    "preferences": {
        "roles": [], "locations": [], "remote": True, "internships": True,
        "max_experience_years": 1, "min_salary_lpa": None, "prefer_full_time": True,
        "avoid_companies": [],
    },
    "answers": {},
}

# Used until you choose your own on the profile page.
STARTER_ROLES = ["SOC Analyst", "Cybersecurity Analyst", "Penetration Tester",
                 "Information Security Analyst", "VAPT Engineer", "Application Security Engineer"]
STARTER_LOCATIONS = ["Bengaluru", "India"]

DEFAULT_SETTINGS = {
    "search_every_hours": 6,
    "min_score": 50,
    "stop_before_submit": False,
    "adzuna_app_id": "",
    "adzuna_app_key": "",
    # Company boards with a public job feed. A board that no longer exists is
    # switched off by itself, and boards are added from job links you save.
    "boards": {
        "greenhouse": ["cloudsek", "commvault", "glance", "groww", "hackerrank", "inmobi",
                       "karya", "purestorage", "razorpaysoftwareprivatelimited",
                       "sumologic", "twilio", "zscaler", "gitlab"],
        "lever": ["100ms", "cred", "fampay", "hevodata", "jumpcloud", "meesho",
                  "mindtickle", "paytm", "zeta"],
        "ashby": ["atlan", "bolna", "composio", "ema", "lyzr", "plotlineso", "sarvam",
                  "SigNoz", "snowflake"],
        "smartrecruiters": ["Eurofins"],
    },
    "boards_off": [],
}


def folder(name: str = "") -> Path:
    path = HOME / name if name else HOME
    path.mkdir(parents=True, exist_ok=True)
    return path


def _merge(base: dict, saved: dict) -> dict:
    out = json.loads(json.dumps(base))
    for key, value in (saved or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _merge(out[key], value)
        elif value is None and isinstance(out.get(key), (str, list, dict, bool, int)):
            continue
        else:
            out[key] = value
    return out


def _load(name: str, base: dict) -> dict:
    path = folder() / name
    if not path.exists():
        return _merge(base, {})
    return _merge(base, json.loads(path.read_text(encoding="utf-8")))


def _save(name: str, data: dict) -> None:
    path = folder() / name
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    try:
        tmp.chmod(0o600)
    except OSError:
        pass
    tmp.replace(path)


def load_profile() -> dict:
    return _load("profile.json", EMPTY_PROFILE)


def save_profile(profile: dict) -> None:
    _save("profile.json", _merge(EMPTY_PROFILE, profile))


def load_settings() -> dict:
    return _load("settings.json", DEFAULT_SETTINGS)


def save_settings(settings: dict) -> None:
    _save("settings.json", settings)


def missing_details(profile: dict) -> list[str]:
    """What must be filled in before the agent can search and apply."""
    checks = [
        ("first name", profile["first_name"]), ("last name", profile["last_name"]),
        ("email", profile["email"]), ("phone", profile["phone"]),
        ("city", profile["city"]), ("skills", profile["skills"]),
        ("education", profile["education"]),
    ]
    missing = [name for name, value in checks if not value]
    if not missing and not profile.get("confirmed_at"):
        missing.append("your confirmation that the details are right")
    return missing
