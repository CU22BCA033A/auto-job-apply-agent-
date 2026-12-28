"""Turns the longer parts of a profile into plain text you can edit, and back."""


def blocks_to_text(items: list[dict], keys: list[str]) -> str:
    out = []
    for item in items:
        lines = [" | ".join(str(item.get(k) or "") for k in keys).rstrip(" |")]
        lines += [f"- {b}" for b in item.get("bullets", [])]
        if item.get("skills"):
            lines.append("Skills: " + ", ".join(item["skills"]))
        out.append("\n".join(lines))
    return "\n\n".join(out)


def text_to_blocks(text: str, keys: list[str], extras: bool = True) -> list[dict]:
    out = []
    for raw in text.replace("\r", "").split("\n"):
        line = raw.strip()
        if not line:
            continue
        if extras and line.startswith("- ") and out:
            out[-1]["bullets"].append(line[2:].strip())
        elif extras and line.lower().startswith("skills:") and out:
            out[-1]["skills"] = split(line[7:])
        else:
            values = [v.strip() for v in line.split("|")]
            item = {k: values[i] if i < len(values) else "" for i, k in enumerate(keys)}
            out.append({**item, "bullets": [], "skills": []} if extras else item)
    return out


def skills_to_text(skills: dict) -> str:
    return "\n".join(f"{group}: {', '.join(items)}" for group, items in skills.items())


def text_to_skills(text: str) -> dict:
    out = {}
    for line in text.replace("\r", "").split("\n"):
        if line.strip():
            group, colon, items = line.partition(":")
            out.setdefault(group.strip() if colon else "Skills", []).extend(split(items if colon else line))
    return out


def split(text: str) -> list[str]:
    return [x.strip() for x in text.replace("\n", ",").split(",") if x.strip()]


def lines(text: str) -> list[str]:
    return [x.strip() for x in text.replace("\r", "").split("\n") if x.strip()]
