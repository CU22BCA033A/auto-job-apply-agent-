"""Step 3: make a resume for one job.

It selects and orders what is in your profile and never adds a skill, number or
job you don't have. An invented claim fails at the first interview or
background check. Plain single-column text, so that applicant tracking systems
can read it.
"""
import re
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import HRFlowable, KeepTogether, ListFlowable, ListItem, Paragraph, SimpleDocTemplate

from . import config
from .match import mentions

REPLACE = {"₹": "Rs ", "→": "->", "≥": ">=", "≤": "<=", "‑": "-", "\u200b": "", "✓": ""}


def _hits(text: str, terms: list[str]) -> int:
    return sum(mentions(t, text) for t in terms)


def _shared(text: str, title: str) -> int:
    """How closely a certificate is about the job's field, by common word beginnings."""
    field = {w[:5] for w in re.findall(r"[a-z]{4,}", title.lower())}
    if field & {"secur", "cyber", "penet", "threa"}:
        field |= {"secur", "cyber", "ethic", "hacki"}
    return len(field & {w[:5] for w in re.findall(r"[a-z]{4,}", text.lower())})


def _built_summary(profile: dict, matched: list[str]) -> str:
    """For a job outside your headline's field: plain facts from the profile."""
    parts = []
    if profile["education"]:
        parts.append(profile["education"][0].get("degree") or "")
    if profile["experience"]:
        job = profile["experience"][0]
        parts.append(f"experience as {job['title']} at {job['company']}")
    if len(profile["projects"]) > 1:
        parts.append(f"{len(profile['projects'])} independent projects")
    text = "; ".join(filter(None, parts))
    text = f"{text}." if text and not text.endswith(".") else text
    if matched:
        text += f" Hands-on with {_join(matched[:7])}."
    return text.strip()


def _join(words: list[str]) -> str:
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"


def tailor(profile: dict, job: dict, matched: list[str]) -> dict:
    """Choose and order the profile's content for this job."""
    words = f"{job['title']} {job['description']}"
    summary, headline = profile["summary"], profile["headline"]
    fits = _hits(summary, matched) >= max(2, len(matched) * 0.4) or \
        any(len(w) > 4 and w.lower() in job["title"].lower() for w in re.findall(r"[A-Za-z]+", headline)
            if w.lower() not in ("engineer", "developer", "analyst", "specialist"))
    def rank(text: str) -> int:
        return _hits(text, matched)

    skills = []
    for group, items in profile["skills"].items():
        wanted = [s for s in items if mentions(s, words) or any(mentions(t, s) for t in matched)]
        skills.append((len(wanted), group, wanted + [s for s in items if s not in wanted]))
    skills.sort(key=lambda s: -s[0])
    if not summary or not fits:
        summary = _built_summary(profile, matched)
        # The matched skills, filled up from the group that fits this job best.
        best = matched + [s for s in (skills[0][2] if skills else []) if not any(mentions(m, s) for m in matched)]
        headline = " | ".join(best[:4]) or headline

    projects = sorted(profile["projects"], key=lambda p: -rank(
        " ".join([p["name"], *p.get("bullets", []), *p.get("skills", [])])))
    return {
        "name": f"{profile['first_name']} {profile['last_name']}".strip(),
        "contact": [", ".join(filter(None, [profile["city"], profile["state"], profile["country"]])),
                    profile["phone"], profile["email"], *[re.sub(r"^https?://(www\.)?|/$", "", link) for link in profile["links"].values() if link]],
        "headline": headline, "summary": summary,
        "skills": [(group, items) for _, group, items in skills],
        # Jobs stay in time order, as recruiters expect. Their bullets are ordered by fit.
        "experience": [{**e, "bullets": sorted(e.get("bullets", []), key=lambda b: -rank(b))}
                       for e in profile["experience"]],
        "projects": [{**p, "bullets": sorted(p.get("bullets", []), key=lambda b: -rank(b))} for p in projects],
        "education": profile["education"],
        "certifications": sorted(profile["certifications"], key=lambda c: (-rank(c), -_shared(c, job["title"]))),
    }


def _clean(text) -> str:
    text = str(text or "")
    for bad, good in REPLACE.items():
        text = text.replace(bad, good)
    return escape(text.encode("cp1252", "ignore").decode("cp1252"))


def _story(doc: dict, size: float) -> list:
    ink, accent = HexColor("#1a1a1a"), HexColor("#1f3a5f")
    base = ParagraphStyle("base", fontName="Helvetica", fontSize=size, leading=size * 1.28, textColor=ink)
    name = ParagraphStyle("name", base, fontName="Helvetica-Bold", fontSize=size + 8, leading=size + 12,
                          alignment=TA_CENTER, textColor=accent)
    middle = ParagraphStyle("middle", base, alignment=TA_CENTER)
    head = ParagraphStyle("head", base, fontName="Helvetica-Bold", fontSize=size + 1, spaceBefore=size * 0.7,
                          textColor=accent)
    item = ParagraphStyle("item", base, spaceBefore=size * 0.25)
    out = [Paragraph(_clean(doc["name"]), name)]
    if doc["headline"]:
        out.append(Paragraph(f"<b>{_clean(doc['headline'])}</b>", middle))
    out.append(Paragraph(" | ".join(_clean(c) for c in doc["contact"] if c), middle))

    def section(title):
        out.append(Paragraph(title.upper(), head))
        out.append(HRFlowable(width="100%", thickness=0.6, color=accent, spaceBefore=1, spaceAfter=2))

    def bullets(lines):
        return ListFlowable([ListItem(Paragraph(_clean(b), base), leftIndent=11) for b in lines],
                            bulletType="bullet", start="•", bulletFontSize=size, leftIndent=11)

    if doc["summary"]:
        section("Summary")
        out.append(Paragraph(_clean(doc["summary"]), base))
    if doc["skills"]:
        section("Skills")
        for group, items in doc["skills"]:
            out.append(Paragraph(f"<b>{_clean(group)}:</b> {_clean(', '.join(items))}", base))
    if doc["experience"]:
        section("Experience")
        for e in doc["experience"]:
            when = " - ".join(filter(None, [e.get("start"), e.get("end")]))
            line = ", ".join(filter(None, [e.get("company"), e.get("location")]))
            top = f"<b>{_clean(e.get('title'))}</b>, {_clean(line)}" + (f" | {_clean(when)}" if when else "")
            out.append(KeepTogether([Paragraph(top, item), bullets(e["bullets"])] if e["bullets"]
                                    else [Paragraph(top, item)]))
    if doc["projects"]:
        section("Projects")
        for p in doc["projects"]:
            tools = f" | {_clean(', '.join(p['skills']))}" if p.get("skills") else ""
            link = f" | {_clean(p['link'])}" if p.get("link") else ""
            top = Paragraph(f"<b>{_clean(p['name'])}</b>{tools}{link}", item)
            out.append(KeepTogether([top, bullets(p["bullets"])] if p["bullets"] else [top]))
    if doc["education"]:
        section("Education")
        for e in doc["education"]:
            when = " - ".join(filter(None, [e.get("start"), e.get("end")]))
            line = ", ".join(filter(None, [e.get("school"), e.get("location")]))
            rest = " | ".join(_clean(x) for x in (line, when, e.get("score")) if x)
            out.append(Paragraph(f"<b>{_clean(e.get('degree'))}</b><br/>{rest}", item))
    if doc["certifications"]:
        section("Certifications")
        out.append(Paragraph(_clean("; ".join(doc["certifications"])), base))
    return out


def _render(doc: dict, path: Path, size: float) -> int:
    pdf = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=11 * mm, bottomMargin=11 * mm,
                            title=f"{doc['name']} - Resume", author=doc["name"])
    pdf.build(_story(doc, size))
    return pdf.page


def _slug(text: str, limit: int) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")[:limit].strip("_")


def make(profile: dict, job: dict, matched: list[str]) -> Path:
    """Write the resume for this job and return its path. It aims for one page."""
    doc = tailor(profile, job, matched)
    day = config.folder(f"resumes/{date.today().isoformat()}")
    name = "_".join(filter(None, [_slug(doc["name"], 30), _slug(job["company"], 30), _slug(job["title"], 40)]))
    path = day / f"{name}_{job['id']}.pdf"
    size = 9.6
    # The least relevant content goes first: extra projects, then extra certifications.
    while _render(doc, path, size) > 1:
        if len(doc["projects"]) > 4:
            doc["projects"] = doc["projects"][:-1]
        elif len(doc["certifications"]) > 6:
            doc["certifications"] = doc["certifications"][:6]
        elif size > 8.8:
            size -= 0.2
        elif len(doc["projects"]) > 2:
            doc["projects"] = doc["projects"][:-1]
        else:
            break  # A long career: two readable pages beat one that is cut.
    return path
