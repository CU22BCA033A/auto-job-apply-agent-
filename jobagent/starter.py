"""Loads jobs that were prepared elsewhere, with their resumes and form answers."""
import json
import re
import zipfile
from pathlib import PurePosixPath

from . import config, db, service

LIMIT = 20 * 1024 * 1024


class BadPack(Exception):
    pass


def load(stream) -> tuple[int, int]:
    """Returns how many jobs were added, and how many the pack holds.

    A pack never carries permission: every job in it waits for yours.
    """
    try:
        with zipfile.ZipFile(stream) as pack:
            files = {PurePosixPath(i.filename).name: i for i in pack.infolist() if not i.is_dir()}
            if sum(i.file_size for i in files.values()) > LIMIT:
                raise BadPack("That file is too large.")
            entries = json.loads(pack.read(files["applications-prepared.json"]))
            details = json.loads(pack.read(files["profile.json"])) if "profile.json" in files else None
            added = sum(_add(pack, files, entry) for entry in entries)
    except (zipfile.BadZipFile, KeyError, TypeError, AttributeError, ValueError) as err:
        raise BadPack("That is not a file with prepared jobs.") from err
    # Your own checked details are never replaced.
    if details and not config.load_profile()["email"]:
        details.pop("confirmed_at", None)
        config.save_profile(details)
    return added, len(entries)


def _add(pack, files, entry: dict) -> bool:
    words = [*entry.get("jd_keywords", []), entry.get("gap") or ""]
    job_id = service.consider(
        {"source": "Prepared", "url": entry["apply_url"], "title": entry["role"], "company": entry["company"],
         "location": entry.get("location") or "", "description": "\n".join(words), "posted": ""},
        config.load_profile(), config.load_settings(), chosen=True)
    if not job_id:
        return False
    fields = {"answers": entry.get("answers", {}), "note": entry.get("gap") or ""}
    name = PurePosixPath(entry.get("resume_pdf") or "").name
    if name in files and re.fullmatch(r"[\w. -]+\.pdf", name):
        path = config.folder(f"resumes/prepared_{job_id}") / name
        path.write_bytes(pack.read(files[name]))
        fields.update(resume=str(path), resume_fixed=1)
    db.update(job_id, **fields)
    return True
