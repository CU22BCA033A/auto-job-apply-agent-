"""The record of your applications, on the dashboard and as a spreadsheet."""
import io
import logging
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

from . import config, db

STAGES = ["Applied", "Test or assignment", "Interview", "Offer", "Rejected", "No reply"]
COLUMNS = [("Applied on", 18), ("Company", 24), ("Role", 38), ("Location", 26), ("Stage", 18), ("Notes", 36),
           ("Match", 8), ("Found on", 14), ("Job link", 12), ("Resume used", 46)]


def workbook() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = "Applications"
    sheet.append([name for name, _ in COLUMNS])
    for i, (_, width) in enumerate(COLUMNS, 1):
        sheet.cell(1, i).font = Font(bold=True)
        sheet.column_dimensions[get_column_letter(i)].width = width
    sheet.freeze_panes = "A2"
    for row, job in enumerate(db.listing("applied", order="applied_at DESC", limit=100000), 2):
        resume = Path(job["resume"]) if job["resume"] else None
        values = [job["applied_at"].replace("T", " ")[:16], job["company"], job["title"], job["location"],
                  job["stage"], job["notes"], job["score"], job["source"], "Open job",
                  resume.name if resume else ""]
        for i, value in enumerate(values, 1):
            cell = sheet.cell(row, i, value)
            if isinstance(value, str):
                cell.data_type = "s"  # A job title that starts with "=" must stay text.
        sheet.cell(row, 9).hyperlink = job["url"]
        if resume and resume.is_file():
            sheet.cell(row, 10).hyperlink = resume.as_uri()
        for i in (9, 10):
            sheet.cell(row, i).font = Font(color="0563C1", underline="single")
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(COLUMNS))}{sheet.max_row}"
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def save() -> None:
    """Keep Applications.xlsx in the agent's folder up to date."""
    try:
        (config.folder() / "Applications.xlsx").write_bytes(workbook())
    except PermissionError:  # It is open in Excel. The next change writes it.
        logging.getLogger("jobagent").info("Applications.xlsx is open, so it was not updated")
