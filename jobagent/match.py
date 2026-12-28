"""Step 2: check whether a job suits you, and why."""
import re

from .config import STARTER_LOCATIONS, STARTER_ROLES

# Terms employers scan for. Anything in your profile is added to these.
TERMS = """
Python|Java|JavaScript|TypeScript|C++|C#|Golang|Rust|PHP|Ruby|Kotlin|Swift|Scala|Bash|PowerShell|SQL|HTML|CSS
React|Next.js|Node.js|Express|Angular|Vue|Django|Flask|FastAPI|Spring Boot|.NET|REST API|GraphQL|Microservices
MySQL|PostgreSQL|MongoDB|Redis|Elasticsearch|Kafka|Supabase|Firebase
AWS|Azure|Google Cloud|Docker|Kubernetes|Terraform|Ansible|Jenkins|CI/CD|Linux|Git|IAM
Machine Learning|Deep Learning|TensorFlow|PyTorch|scikit-learn|Pandas|NumPy|NLP|Computer Vision|LLM|LangChain|RAG
Prompt Engineering|AI Agents|Vector Database|Hugging Face|OpenAI|Data Analysis|Power BI|Tableau|Excel
VAPT|Penetration Testing|Vulnerability Assessment|Burp Suite|OWASP|Metasploit|Nmap|Nessus|Wireshark|Kali
SIEM|Splunk|Microsoft Sentinel|QRadar|EDR|Incident Response|Threat Hunting|Threat Intelligence|SOC|MITRE ATT&CK
NIST|ISO 27001|Firewall|IDS|Active Directory|Zero Trust|SAST|DAST|API Security|Digital Forensics|Malware Analysis
Phishing|Cryptography|Networking|TCP/IP|Data Structures|Algorithms|Unit Testing|Selenium|Agile|Jira
""".replace("\n", "|").strip("|").split("|")

ALIASES = {
    "REST API": r"rest(?:ful)?[ -]?apis?", "Google Cloud": r"google cloud|gcp",
    "Node.js": r"node(?:\.?js)?", "React": r"react(?:\.?js)?", "Next.js": r"next\.?js",
    "Golang": r"golang", "LLM": r"llms?|large language models?", "SOC": r"soc|security operations cent(?:er|re)",
    "RAG": r"rag|retrieval[ -]augmented generation", "Kubernetes": r"kubernetes|k8s",
    "Penetration Testing": r"penetration test(?:ing|s|er)?|pen[ -]?test(?:ing|er|s)?",
    "Vulnerability Assessment": r"vulnerability (?:assessments?|scann?ing|management)",
    "AI Agents": r"ai agents?|agentic", "Vector Database": r"vector (?:databases?|dbs?|stores?)",
    "OWASP": r"owasp(?: top (?:10|ten)| zap)?", "MITRE ATT&CK": r"mitre(?: att&?ck)?",
    "NIST": r"nist(?: csf)?", "PostgreSQL": r"postgres(?:ql)?", "CI/CD": r"ci ?/ ?cd",
    "Machine Learning": r"machine learning|ml", "IDS": r"ids|ips|ids/ips", "OpenAI": r"openai(?: apis?)?",
    "AWS": r"aws|amazon web services", "Networking": r"networking|network protocols?",
}

SENIOR = re.compile(r"\b(senior|sr|staff|principal|lead|manager|director|head|architect|vp|"
                    r"vice president|chief|ii|iii|iv|expert|specialist ?[2-9])\b", re.I)
# In these titles the word does not mean years of experience.
NOT_SENIOR = re.compile(r"\b(staff consultant|lead generation)\b", re.I)
JUNIOR = re.compile(r"\b(fresher|freshers|intern|internship|trainee|graduate|new grad|entry[ -]level|junior|jr|"
                    r"associate|apprentice|campus|early career|0 ?(?:-|–|to) ?[12] ?(?:years?|yrs?))\b", re.I)
YEARS = re.compile(r"(?<![\d.])(\d{1,2})(?:\.\d)?\s*(?:\+|plus)?\s*(?:(?:-|–|—|to)\s*(\d{1,2})\s*\+?)?\s*"
                   r"(?:years?|yrs?)\b", re.I)
SCAM = [
    (re.compile(r"\b(registration|training|joining|processing|application|security)\s+(fee|deposit|charges?)\b", re.I),
     "Mentions a fee or deposit. Real employers don't charge you."),
    (re.compile(r"\b(whats ?app|telegram)\b", re.I), "Asks to continue on WhatsApp or Telegram."),
    (re.compile(r"\bearn\b.{0,30}\b(daily|per day|weekly)\b", re.I), "Promises daily or weekly earnings."),
]
PLACES = {"bengaluru": "bengaluru|bangalore", "bangalore": "bengaluru|bangalore",
          "mumbai": "mumbai|bombay", "delhi": "delhi|ncr|noida|gurgaon|gurugram",
          "gurugram": "gurgaon|gurugram", "chennai": "chennai|madras"}
INDIA = re.compile(r"\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurgaon|gurugram|"
                   r"kolkata|kochi|ahmedabad|jaipur|coimbatore|mysuru|mysore|indore|karnataka)\b", re.I)
ANYWHERE = re.compile(r"\b(worldwide|anywhere|global|apac|asia)\b", re.I)
SMALL_WORDS = {"and", "of", "the", "for", "in", "a", "engineer", "developer", "analyst", "specialist"}


def _pattern(term: str) -> str:
    return ALIASES.get(term) or re.escape(term)


def mentions(term: str, text: str) -> bool:
    return bool(re.search(rf"(?<![\w+#])(?:{_pattern(term)})(?![\w+#])", text, re.I))


def profile_text(profile: dict) -> str:
    """Everything your profile says you have done, used as the only evidence for a skill."""
    parts = [profile["headline"], profile["summary"], *profile["certifications"]]
    for group, skills in profile["skills"].items():
        parts += [group, *skills]
    for item in [*profile["experience"], *profile["projects"]]:
        parts += [item.get("title") or item.get("name") or "", *item.get("bullets", []), *item.get("skills", [])]
    parts += [e.get("degree") or "" for e in profile["education"]]
    return "\n".join(parts)


def job_terms(text: str, profile: dict) -> list[str]:
    own = [s for group in profile["skills"].values() for s in group]
    seen, out = set(), []
    for term in [*TERMS, *own]:
        if term.lower() not in seen and mentions(term, text):
            seen.add(term.lower())
            out.append(term)
    # "OWASP" and "OWASP Top 10" are one requirement, not two.
    return [t for t in out if not any(t != o and t.lower() in o.lower().split() for o in out)]


def years_needed(text: str) -> int | None:
    """The highest minimum experience the text asks for, or None if it says nothing."""
    found = []
    for m in YEARS.finditer(text):
        near = text[max(0, m.start() - 70):m.end() + 70].lower()
        before = text[max(0, m.start() - 25):m.start()].lower()
        if "experience" not in near and "exp" not in near.split():
            continue
        if re.search(r"\b(over|past|last|for|with our|founded)\s*(?:the\s*)?$", before) or int(m[1]) > 15:
            continue
        found.append(int(m[1]))
    return max(found) if found else None


def top_pay_lpa(text: str) -> float | None:
    """The highest yearly pay the text states in lakhs, or None."""
    found = re.findall(r"(?:(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*)?(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?)\b", text, re.I)
    return max((float(high) for _, high in found), default=None)


def title_fit(title: str, roles: list[str]) -> float:
    words = set(re.findall(r"[a-z+#.]+", title.lower()))
    best = 0.0
    for role in roles:
        need = set(re.findall(r"[a-z+#.]+", role.lower()))
        if not need:
            continue
        weight = {w: 1 if w in SMALL_WORDS else 3 for w in need}
        best = max(best, sum(weight[w] for w in need & words) / sum(weight.values()))
    security = (r"\b(security|cyber\w*|soc|vapt|penetration|pentest\w*|infosec|vulnerability|threat|"
                r"incident response|forensics?|grc|technology risk|it risk)\b")
    ai = r"\b(ai|ml|llm|genai|machine learning|nlp)\b"
    software = r"\b(software|sde|backend|frontend|full[ -]?stack|python|web|developer|programmer)\b"
    for family in (security, ai, software):
        if re.search(family, title, re.I) and any(re.search(family, r, re.I) for r in roles):
            best = max(best, 0.7)
    return best


def _in_place(place: str, where: str) -> bool:
    if place in ("remote", "hybrid"):
        return False  # A way of working, not a place. The remote setting covers it.
    if place in ("india", "pan india", "anywhere in india"):
        return bool(INDIA.search(where))
    return bool(re.search(PLACES.get(place) or re.escape(place), where, re.I))


def analyse(job: dict, profile: dict) -> dict:
    """Score a job from 0 to 100. `blockers` are reasons that rule it out."""
    prefs = profile["preferences"]
    roles = prefs["roles"] or STARTER_ROLES
    places = prefs["locations"] or STARTER_LOCATIONS
    title, where, text = job["title"], job["location"], f"{job['title']}\n{job['description']}"
    reasons, blockers = [], []

    own = profile_text(profile)
    asked = job_terms(text, profile)
    matched = [t for t in asked if mentions(t, own)]
    missing = [t for t in asked if t not in matched]
    if asked:
        # A posting that names one or two skills says little, so it counts for less.
        sure = min(1.0, len(asked) / 5)
        share = min(1.0, len(matched) / len(asked) * 1.25)
        skill_points = 45 * (sure * share + (1 - sure) * 0.45)
        reasons.append(f"You have {len(matched)} of the {len(asked)} skills it names")
    else:
        skill_points = 20
        reasons.append("The posting names no skills the agent knows")

    fit = title_fit(title, roles)
    if fit < 0.34:
        blockers.append("The job title is not one you are looking for")

    limit = prefs["max_experience_years"]
    years = years_needed(text)
    if SENIOR.search(NOT_SENIOR.sub("", title)):
        blockers.append("Senior role")
    if years is not None and years > limit:
        blockers.append(f"Asks for {years}+ years of experience")
    junior = JUNIOR.search(title) or JUNIOR.search(job["description"])
    if years is not None and years <= limit or junior:
        level_points = 15
        reasons.append("Open to freshers" if not years else f"Asks for {years} year of experience")
    else:
        level_points = 6
        reasons.append("Experience is not stated")
    intern = bool(re.search(r"\bintern(ship)?\b", title, re.I))
    if intern and not prefs["internships"]:
        blockers.append("Internship")
    if intern and prefs["prefer_full_time"]:
        level_points -= 7
        reasons.append("Internship, and you prefer full-time")
    pay = top_pay_lpa(text)
    if pay is not None and prefs["min_salary_lpa"] and not intern:
        if pay < prefs["min_salary_lpa"]:
            blockers.append(f"Pays up to {pay:g} LPA")
        else:
            reasons.append(f"States pay up to {pay:g} LPA")

    remote = bool(re.search(r"\bremote\b|work from home", where, re.I))
    near = any(_in_place(p.lower().strip(), where) for p in places if p.strip())
    in_reach = bool(INDIA.search(where) or ANYWHERE.search(where) or not where)
    if near:
        place_points = 15
        reasons.append(f"In {where}")
    elif remote and prefs["remote"] and (in_reach or re.fullmatch(r"\W*remote\W*", where, re.I)):
        place_points = 15
        reasons.append("Remote and open to India")
    elif not where:
        place_points = 7
        reasons.append("Location is not stated")
    else:
        place_points = 0
        blockers.append(f"Location is {where}")

    if any(c.strip() and c.lower().strip() in job["company"].lower() for c in prefs["avoid_companies"]):
        blockers.append("A company you avoid")
    warnings = [note for pattern, note in SCAM if pattern.search(text)]
    return {"score": round(skill_points + 25 * min(1, fit) + level_points + place_points),
            "reasons": reasons, "blockers": blockers, "warnings": warnings,
            "matched": matched, "missing": missing}
