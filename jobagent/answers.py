"""Answers for application forms, from your profile and what you have told the agent."""
import re

NEGATION = re.compile(r"\b(not|without|never|unable|cannot|can't|don't|won't)\b", re.I)
COUNTRIES = re.compile(r"\b(india|united states|usa|united kingdom|uk|canada|germany|australia|singapore|"
                       r"uae|dubai|ireland|netherlands|europe|eu|japan)\b", re.I)

# Simple fields. The whole label must match, so that "Father's name" or
# "Company name" is never filled with your own name.
FIELDS = [
    (r"(legal |given )?first( |-)?name|given name|forename", lambda p: p["first_name"]),
    (r"(legal )?last( |-)?name|surname|family name", lambda p: p["last_name"]),
    (r"(your )?(full |legal |candidate |applicant )*name|name \(?as per .*", lambda p: _full_name(p)),
    (r"(your |confirm |confirm your )?e-?mail( address| id)?", lambda p: p["email"]),
    (r"(your )?(mobile|phone|contact|cell|telephone)( phone)?( number| no\.?)?", lambda p: p["phone"]),
    (r"(your )?linked ?in( profile)?( url| link)?", lambda p: p["links"]["linkedin"]),
    (r"(your )?git ?hub( profile)?( url| link)?", lambda p: p["links"]["github"]),
    (r"(your )?(portfolio|personal website|website)( url| link)?|other website",
     lambda p: p["links"]["portfolio"]),
    (r"(current )?city|(current )?location( \(city\))?|where are you (currently )?(located|based)",
     lambda p: p["city"]),
    (r"(current |home |your )?address", lambda p: ", ".join(x for x in (p["city"], p["state"]) if x)),
    (r"state|state/province|province", lambda p: p["state"]),
    (r"(current )?country( of residence)?", lambda p: p["country"]),
    (r"(current |most recent )?(school|college|university)( name)?",
     lambda p: p["education"][0].get("school") if p["education"] else ""),
    (r"(highest )?(degree|qualification)( name)?",
     lambda p: p["education"][0].get("degree") if p["education"] else ""),
    (r"cgpa|gpa|(current |graduation )cgpa", lambda p: _cgpa(p)),
]

# Different wordings of one question. An answer saved under one is used for the others.
TOPICS = {
    "notice": r"notice period",
    "join": r"how soon can you (join|start)|when can you (join|start)|available to (join|start)|start date|"
            r"date of joining|joining date",
    "tenth": r"\b(10th|ssc|sslc|class x|tenth)\b",
    "twelfth": r"\b(12th|hsc|puc|class xii|twelfth|intermediate)\b",
    "backlogs": r"\bbacklogs?\b|\barrears?\b",
    "relocate": r"\brelocat(e|ion|ing)\b",
    "authorized": r"(authori[sz]ed|eligible|legal(ly)? .*right|right) to work|work authori[sz]ation",
    "sponsorship": r"\bsponsorship\b",
    "current_pay": r"\bcurrent (annual |yearly )?(ctc|salary|compensation)\b",
    "expected_pay": r"\b(expected|desired) (annual |yearly )?(ctc|salary|compensation)\b|"
                    r"(salary|compensation|ctc) expectations?",
    "experience": r"^total (years of )?(work )?experience( \(?in years\)?)?$|^years of full-time experience$",
    "shifts": r"\b(rotat\w*|night) shifts?\b",
    "why": r"why (do you want|are you interested in|are you applying for) (this|the) (role|job|position)|"
           r"^additional information$|^cover letter$|^add a cover letter or anything else",
    "graduated": r"completed your (degree|graduation)",
    "certificate": r"degree certificate",
}


def _full_name(p):
    return f"{p['first_name']} {p['last_name']}".strip()


def _cgpa(p):
    found = re.search(r"\d+(\.\d+)?", (p["education"][0].get("score") or "") if p["education"] else "")
    return found[0] if found else ""


def normal(label: str) -> str:
    label = re.sub(r"[*✱•:?]|\((required|optional)\)", " ", label.lower())
    return re.sub(r"\s+", " ", label).strip(" .-")


def topics(label: str) -> set[str]:
    text = normal(label)
    return {name for name, pattern in TOPICS.items() if re.search(pattern, text)}


def _places(label: str) -> set[str]:
    same = {"usa": "us", "united states": "us", "united kingdom": "uk"}
    found = {same.get(c.lower(), c.lower()) for c in COUNTRIES.findall(label)}
    # Capitals only, since "us" is also a common word.
    return found | ({"us"} if re.search(r"\bU\.?S\b", label) else set())


def find(label: str, profile: dict, own: dict | None = None) -> str:
    """The answer for a form's question, or "" when you must be asked.

    `own` holds answers you gave for this one job.
    """
    text = normal(label)
    if not text:
        return ""
    saved = {**profile["answers"], **(own or {})}
    for question, answer in saved.items():
        if answer and normal(question) == text:
            return str(answer)
    for pattern, value in FIELDS:
        if re.fullmatch(pattern, text):
            return str(value(profile) or "")
    subject = topics(label)
    # Reuse an answer only for one clear subject, the same country and the same
    # yes/no direction. A wrong answer on a form is worse than one more question.
    if len(subject) == 1:
        for question, answer in saved.items():
            if answer and topics(question) == subject and _places(question) == _places(label) \
                    and bool(NEGATION.search(question)) == bool(NEGATION.search(label)):
                return str(answer)
    return ""


def choose(answer: str, options: list[str]) -> int | None:
    """The option that says the same as the answer. None when that is not certain."""
    want = normal(answer)
    names = [normal(o) for o in options]
    if not want:
        return None
    if names.count(want) == 1:
        return names.index(want)
    if lead := re.match(r"(yes|no)\b", want):  # also "Yes, anywhere in India"
        want = lead[1]
        same = [i for i, n in enumerate(names) if re.match(rf"{want}\b", n)]
    elif re.fullmatch(r"\+?\d+([.,]\d+)?%?", want):
        return None
    else:
        same = [i for i, n in enumerate(names) if n and re.search(rf"(?<!\w){re.escape(want)}(?!\w)", n)]
    return same[0] if len(same) == 1 else None
