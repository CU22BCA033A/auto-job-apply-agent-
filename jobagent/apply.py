"""Step 4: fill in and send one application, in a browser on your computer.

It never works around a CAPTCHA or a sign-in, never guesses an answer, never
sends the same application twice, and never reports "applied" unless the site
confirmed it.
"""
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import Error, sync_playwright

from . import answers, config

SCAN = (Path(__file__).parent / "scan.js").read_text(encoding="utf-8")

SUBMIT = re.compile(r"^\s*(submit( (my |your )?(job )?application)?|apply( now)?|send( my)? application|"
                    r"complete application|finish( application)?)\s*$", re.I)
NEXT = re.compile(r"^\s*(next( step)?|continue|save (and|&) (continue|next)|proceed)\s*$", re.I)
OPEN = re.compile(r"^\s*(apply( now| here| online)?|apply (for|to) (this|the) (job|role|position)|"
                  r"i'?m interested|start (your )?application|apply manually|application( form)?)\s*$", re.I)
DONE = re.compile(r"(thank(s| you) for (applying|your application|your interest|submitting)|"
                  r"application (has been |was |is )?(successfully )?(submitted|received|sent|complete)|"
                  r"success(fully)? (applied|submitted)|(we have|we've|we) received your application|"
                  r"you('ve| have) (already )?applied)", re.I)
CLOSED = re.compile(r"(no longer (accepting|available|open|active)|(job|position|role|posting) (has been |is |was )?"
                    r"(closed|filled|expired|not found)|page (not found|you.{0,20}looking for))", re.I)
CODE = re.compile(r"(verification|security|one[- ]time) code|code (was |has been |we )?sent|\botp\b", re.I)
NO_COOKIES = re.compile(r"^\s*(decline|deny|reject)( all)?( cookies)?\s*$", re.I)
# Sites guess these from your internet connection, so a value that is already there proves nothing.
GUESSED = re.compile(r"\b(address|location|city|state|region|country)\b", re.I)
PICTURE_CODE = re.compile(r"captcha|(characters|letters|text|code) (shown |you see )?in the (image|picture)", re.I)
RESUME = re.compile(r"\b(resume|résumé|cv|curriculum)\b|resume", re.I)
NOT_RESUME = re.compile(r"cover|letter|photo|picture|autofill|auto-fill|transcript|certificate|portfolio", re.I)

# These sites forbid automated applying, and may lock the account that does it.
MANUAL_SITES = ("linkedin.com", "naukri.com", "indeed.com", "glassdoor.co.in", "glassdoor.com",
                "foundit.in", "internshala.com", "wellfound.com")


@dataclass
class Result:
    status: str  # applied, needs_answers, needs_you, check, closed, failed
    note: str = ""
    questions: list = field(default_factory=list)


class Browser:
    """One visible browser window with its own sign-ins, apart from your normal one."""

    def __init__(self):
        self._play = self._context = None

    def page(self):
        for attempt in (1, 2):
            try:
                if self._context is None:
                    self._start()
                return self._context.new_page()
            except Error:
                self.close()  # You closed the window. Open a new one.
                if attempt == 2:
                    raise

    def _start(self):
        self._play = sync_playwright().start()
        options = {"headless": os.environ.get("JOBAGENT_HEADLESS") == "1", "no_viewport": True}
        custom = os.environ.get("JOBAGENT_BROWSER")
        choices = [{"executable_path": custom}] if custom else [{"channel": "chrome"}, {"channel": "msedge"}, {}]
        for i, choice in enumerate(choices):
            try:
                self._context = self._play.chromium.launch_persistent_context(
                    str(config.folder("browser")), **options, **choice)
                return
            except Error:
                if i == len(choices) - 1:
                    raise

    def close(self):
        for thing, stop in ((self._context, "close"), (self._play, "stop")):
            try:
                if thing:
                    getattr(thing, stop)()
            except Error:
                pass
        self._play = self._context = None


def _words(page) -> str:
    out = []
    for frame in page.frames:
        try:
            out.append(frame.evaluate("() => document.body ? document.body.innerText : ''"))
        except Error:
            pass
    return "\n".join(out)


def confirmed(page, before: str = "") -> bool:
    """The site says that it has the application, in words that were not there before."""
    old = {m[0].lower() for m in DONE.finditer(before)}
    if any(m[0].lower() not in old for m in DONE.finditer(_words(page))):
        return True
    return bool(re.search(r"/(confirmation|thank[-_]?you|thanks)\b", urlparse(page.url).path, re.I))


def _captcha(page) -> bool:
    """A CAPTCHA that waits for a person. The invisible kind is not one."""
    for frame in page.frames:
        for sel in ("iframe[src*='recaptcha'][src*='anchor']:not([src*='size=invisible'])",
                    "iframe[src*='recaptcha'][src*='bframe']", "iframe[src*='hcaptcha'][src*='challenge']",
                    "iframe[src*='hcaptcha'][src*='checkbox']", "iframe[src*='challenges.cloudflare.com']",
                    "[data-captcha]"):
            try:
                for box in frame.locator(sel).all():
                    size = box.bounding_box()
                    if box.is_visible() and size and size["width"] > 60 and size["height"] > 40 and size["y"] > -1000:
                        return True
            except Error:
                pass
    return False


def _button(frame, pattern):
    for button in frame.locator("button, input[type=submit], input[type=button], a, [role=button]").all():
        try:
            name = button.get_attribute("value") if button.evaluate("e => e.tagName") == "INPUT" \
                else button.inner_text(timeout=1000)
            if pattern.match(name or "") and button.is_visible():
                return button
        except Error:
            pass
    return None


def _forms(page):
    """Frames that hold an application form, each with its questions."""
    found = []
    for frame in page.frames:
        try:
            fields = frame.evaluate(SCAN)
        except Error:
            continue
        files = [f for f in fields if f["type"] == "file"]
        people = [f for f in fields if f["type"] in ("text", "email", "tel") and
                  re.search(r"name|e-?mail|phone|mobile", f["label"], re.I)]
        if files and people or len(people) >= 3:
            found.append((frame, fields))
    return found


def direct(url: str) -> str:
    """The page with the form itself, on sites that keep it apart from the posting."""
    if re.fullmatch(r"https://apply\.workable\.com/[^/]+/j/[^/?#]+/?", url):
        return url.rstrip("/") + "/apply/"
    if re.fullmatch(r"https://jobs(\.eu)?\.lever\.co/[^/]+/[0-9a-f-]{36}/?", url):
        return url.rstrip("/") + "/apply"
    return url


def _decline_cookies(page):
    """A cookie notice can cover the form. Say no to everything that is optional."""
    button = _button(page.main_frame, NO_COOKIES)
    if button:
        try:
            button.click(timeout=3000)
            page.wait_for_timeout(500)
        except Error:
            pass


def _open_form(page):
    """Return the tab with the form, pressing the posting's own Apply button if needed."""
    for _ in range(3):
        for _ in range(8):
            if _forms(page):
                return page
            page.wait_for_timeout(500)
        button = _button(page.main_frame, OPEN)
        if not button:
            return None
        tabs = len(page.context.pages)
        try:
            button.click(timeout=5000)
            page.wait_for_timeout(1500)
        except Error:
            return None
        if len(page.context.pages) > tabs:
            page = page.context.pages[-1]
            page.wait_for_load_state("domcontentloaded")
    return page if _forms(page) else None


def _resume_field(fields):
    files = [f for f in fields if f["type"] == "file"]
    named = [f for f in files if RESUME.search(f"{f['label']} {f['key']}")
             and not NOT_RESUME.search(f"{f['label']} {f['key']}")]
    if named:
        return named[0]
    plain = [f for f in files if not NOT_RESUME.search(f"{f['label']} {f['key']}")]
    return plain[0] if len(plain) == 1 else None


def _at(frame, number):
    return frame.locator(f'[data-ja="{number}"]')


def _tick(frame, number):
    box = _at(frame, number)
    if box.is_checked():
        return
    try:
        if box.is_visible():
            return box.check(timeout=2500)
    except Error:
        pass
    if not box.is_checked():  # A styled control: press its label, as a person would.
        box.evaluate("e => (document.querySelector(`label[for=\"${CSS.escape(e.id)}\"]`) || e.closest('label') || e).click()")


def _combo(frame, item, answer):
    """Pick from a list that opens on click. Returns (picked, options)."""
    box = _at(frame, item["ids"][0])
    options = frame.locator("[role=option]:visible")
    box.click(timeout=5000)
    frame.wait_for_timeout(300)
    names = options.all_inner_texts()
    pick = answers.choose(answer, names) if answer else None
    if answer and pick is None:
        box.fill(answer.split(",")[0])
        for _ in range(12):  # Places are looked up online while you type.
            frame.wait_for_timeout(300)
            typed = options.all_inner_texts()
            pick = answers.choose(answer, typed)
            if pick is None and typed and re.search(r"location|city", item["label"], re.I) and \
                    typed[0].lower().startswith(answer.lower()):
                pick = 0
            if pick is not None:
                break
    if pick is not None:
        options.nth(pick).click(timeout=5000)
        return True, names
    if answer:
        box.fill("")
    box.press("Escape")
    return False, names


def _place(frame, box, answer) -> bool:
    """A place typed into a plain box. Some sites empty it again unless you pick from their list."""
    box.click(timeout=5000)
    box.fill("")
    box.press_sequentially(answer, delay=60)
    found = frame.locator(".dropdown-results > *, [role=option]")
    for _ in range(12):
        frame.wait_for_timeout(300)
        for i, name in enumerate(found.all_inner_texts()):
            if name.strip().lower().startswith(answer.lower()) and found.nth(i).is_visible():
                found.nth(i).click(timeout=5000)
                return bool(box.input_value().strip())
    return bool(box.input_value().strip())


def _fill(frame, item, answer) -> bool:
    kind, box = item["type"], _at(frame, item["ids"][0])
    if kind in ("radios", "buttons", "select"):
        pick = answers.choose(answer, item["options"])
        if pick is None:
            return False
        if kind == "select":
            box.select_option(label=box.evaluate(
                "(e, i) => [...e.options].filter(o => o.value !== '' && !o.disabled)[i].label", pick))
        elif kind == "buttons":
            _at(frame, item["ids"][pick]).click(timeout=5000)
        else:
            _tick(frame, item["ids"][pick])
        return True
    if kind == "checkboxes":
        picks = [answers.choose(part, item["options"]) for part in re.split(r"\s*[;\n]\s*", answer) if part]
        if not picks or None in picks:
            return False
        for pick in picks:
            _tick(frame, item["ids"][pick])
        return True
    if kind in ("checkbox", "radio"):
        if answers.normal(answer) not in ("yes", "i agree", "agree", "true"):
            return False
        _tick(frame, item["ids"][0])
        return True
    if kind == "combo":
        return _combo(frame, item, answer)[0]
    if kind == "number":
        digits = re.search(r"\d+(\.\d+)?", answer.replace(",", ""))
        if not digits:
            return False
        pay = answers.topics(item["label"]) & {"current_pay", "expected_pay"}
        if pay and 0 < float(digits[0]) < 1000 and not re.search(r"\blpa\b|lakh|lac\b", item["label"], re.I):
            return False  # "4.5" would be read as rupees. You are asked for the amount it wants.
        answer = digits[0]
    if kind == "text" and re.search(r"\b(location|city)\b", item["label"], re.I) and not box.input_value():
        return _place(frame, box, answer)
    if box.input_value() != answer:
        box.fill(answer, timeout=5000)
    if kind == "text" and answers.topics(item["label"]) & {"current_pay", "expected_pay"} and box.input_value() != answer:
        return False  # The site dropped the unit: "4.5 LPA" became "4.5", which would be read as rupees.
    return bool(box.input_value().strip())


def _fill_page(frame, fields, profile, own) -> list[dict]:
    """Fill what is known. Returns the required questions that only you can answer."""
    ask = []
    for item in fields:
        if item["type"] in ("file", "password", "search"):
            continue
        answer = answers.find(item["label"], profile, own)
        done = False
        if answer:
            try:
                done = _fill(frame, item, answer)
            except Error:
                done = False
        if done or not item["required"] or (
                item["filled"] and not answer and not GUESSED.search(item["label"])):
            continue
        options = item["options"]
        if item["type"] == "combo" and not options:
            try:
                options = _combo(frame, item, "")[1]
            except Error:
                pass
        ask.append({"label": item["label"], "type": item["type"], "options": options[:60],
                    "tried": answer})
    return ask


def run(page, job: dict, profile: dict, approved, stop_before_submit: bool = False):
    """Apply to one job. Returns (Result, the tab that holds the form).

    `approved` is asked right before sending, so that a job that is no longer
    approved is not sent.
    """
    host = urlparse(job["url"]).hostname or ""
    page.goto(direct(job["url"]), wait_until="domcontentloaded", timeout=60000)
    if any(host == s or host.endswith("." + s) for s in MANUAL_SITES):
        return Result("needs_you", "This site doesn't allow automated applying. The page is open: "
                                   "apply there and upload the resume shown on this card."), page
    form = _open_form(page)
    if form is None:
        page.wait_for_timeout(500)
        if CLOSED.search(_words(page)[:6000]):
            return Result("closed", "The employer's page says this job is closed."), page
        return Result("needs_you", "I could not find a form I can fill, or the site wants you to sign in. "
                                   "The page is open: finish it there with the resume shown on this card."), page
    page, uploaded = form, False
    _decline_cookies(page)
    own = job["answers"]
    for _ in range(8):  # pages of one form
        forms = _forms(page)
        frame, fields = forms[0] if forms else (page.main_frame, page.main_frame.evaluate(SCAN))
        if not uploaded and (target := _resume_field(fields)):
            _at(frame, target["ids"][0]).set_input_files(job["resume"], timeout=15000)
            uploaded = True
            page.wait_for_timeout(3000)  # Some sites now read the resume and refill the form.
            fields = frame.evaluate(SCAN)
        ask = _fill_page(frame, fields, profile, own)
        # An answer can open a further question.
        page.wait_for_timeout(300)
        again = frame.evaluate(SCAN)
        if {(f["label"], f["type"]) for f in again} - {(f["label"], f["type"]) for f in fields}:
            fields, ask = again, _fill_page(frame, again, profile, own)
        if any(PICTURE_CODE.search(q["label"]) for q in ask):
            return Result("needs_you", "This site asks you to type the letters from a picture (a CAPTCHA), "
                                       "so nothing was sent. Apply on its page with the resume on this card."), page
        if ask:
            return Result("needs_answers", "The form asks something I don't know yet.", ask), page
        files = [f for f in frame.evaluate(SCAN) if f["type"] == "file" and f["required"] and not f["filled"]]
        if files and not (uploaded and len(files) == 1 and RESUME.search(files[0]["label"] + files[0]["key"])):
            return Result("needs_you", f"The form wants another file: {files[0]['label'] or 'not named'}. "
                                       "The rest is filled in. Add the file and submit it in the open tab."), page

        send, onward = _button(frame, SUBMIT), _button(frame, NEXT)
        if not send and onward:
            before = _words(page)
            onward.click(timeout=10000)
            page.wait_for_timeout(1500)
            if _words(page) == before:
                return Result("needs_you", "The form did not go to its next page. "
                                           "Please check the open tab and finish it there."), page
            continue
        if not send:
            return Result("needs_you", "The form is filled in, but I could not find its submit button. "
                                       "Please send it in the open tab."), page
        if not uploaded:
            return Result("needs_you", "This form has no place I recognise for the resume. "
                                       "Please check the open tab, add the resume and submit it."), page
        if _captcha(page):
            return Result("needs_you", "The form is filled in. Solve the CAPTCHA and press submit "
                                       "in the open tab."), page
        if stop_before_submit:
            return Result("needs_you", "The form is filled in. You asked to press submit yourself: "
                                       "do that in the open tab."), page
        if not approved():
            return Result("failed", "Not sent, because the approval was withdrawn."), page
        before = _words(page)
        try:
            send.click(timeout=10000)
        except Error:
            return Result("check", "I pressed submit, but the site did not react as expected. "
                                   "Check the open tab and your email."), page
        return _after_submit(page, frame, before), page
    return Result("needs_you", "The form has more pages than I can follow. Please finish it in the open tab."), page


def _after_submit(page, frame, before: str) -> Result:
    for _ in range(50):
        page.wait_for_timeout(500)
        if confirmed(page, before):
            return Result("applied", "The site confirmed your application.")
        if _captcha(page):
            return Result("needs_you", "The site shows a CAPTCHA. Solve it in the open tab to send the form.")
        words = _words(page)
        if CODE.search(words) and not CODE.search(before):
            return Result("needs_you", "The site emailed you a code. Enter it in the open tab to finish.")
        try:
            wrong = [f["label"] for f in frame.evaluate(SCAN) if f.get("invalid")]
        except Error:
            wrong = []
        if wrong:
            return Result("needs_you", "The site did not accept: " + ", ".join(wrong[:5]) +
                          ". Correct it in the open tab and submit.")
    return Result("check", "I pressed submit, but the site showed no confirmation. "
                           "Check the open tab and your email before trying again.")
