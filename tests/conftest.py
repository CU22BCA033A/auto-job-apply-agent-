import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import pytest

from jobagent import config

# An invented person. Never put real details in this public repository.
PROFILE = {
    "first_name": "Asha", "last_name": "Rao", "email": "asha@example.com", "phone": "+91-9000000000",
    "city": "Bengaluru", "state": "Karnataka", "country": "India",
    "links": {"linkedin": "https://linkedin.example/asha", "github": "", "portfolio": ""},
    "headline": "Security Analyst", "summary": "Security analyst who tests web applications with Burp Suite and Nmap.",
    "education": [{"degree": "BCA", "school": "Example University", "location": "Bengaluru",
                   "start": "2023", "end": "2026", "score": "CGPA: 8.1/10"}],
    "skills": {"Security": ["Burp Suite", "Nmap", "Splunk"], "Code": ["Python", "Flask"]},
    "experience": [{"title": "Security Intern", "company": "Example Ltd", "location": "Bengaluru",
                    "start": "Jan 2026", "end": "May 2026",
                    "bullets": ["Wrote reports.", "Watched Splunk alerts."], "skills": []}],
    "projects": [{"name": "Shop", "link": "", "bullets": ["Built a shop with Flask."], "skills": ["Flask"]},
                 {"name": "Scanner", "link": "", "bullets": ["Built a port scanner with Nmap."], "skills": []}],
    "certifications": ["Example Certificate"],
    "preferences": {"roles": ["SOC Analyst"], "locations": ["Bengaluru"], "remote": True, "internships": True,
                    "max_experience_years": 1, "min_salary_lpa": 4, "avoid_companies": ["BadCo"]},
    "answers": {"Are you willing to relocate?": "Yes, anywhere in India", "What is your 12th percentage?": "64%",
                "What is your expected CTC?": "4.5 LPA",
                "Do you have any active backlogs?": "No", "Are you authorized to work in India?": "Yes"},
    "confirmed_at": "2026-01-01T00:00:00",
}


@pytest.fixture
def profile(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "HOME", tmp_path / "home")
    config.save_profile(json.loads(json.dumps(PROFILE)))
    return config.load_profile()


@pytest.fixture
def site():
    """A practice employer. site.sent holds every application it received."""
    folder, sent = Path(__file__).parent / "forms", []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            name = urlparse(self.path).path.strip("/")
            page = b"<h1>Thanks</h1>" if name == "thanks" else (folder / f"{name}.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page)

        def do_POST(self):
            sent.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(200)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    server.sent, server.url = sent, f"http://127.0.0.1:{server.server_port}"
    yield server
    server.shutdown()
