# Job search and apply agent

**The website is in [`web/`](web/README.md).** It runs online with nothing to install, and [its guide](web/README.md) has the steps to deploy it on Vercel. The rest of this page is about the older version that runs on your own computer.

Finds jobs that suit you, makes a resume for each one, and applies when you press **Apply**. It runs on your own computer and is free to run.

## Set up on Windows

1. Download this project: **Code > Download ZIP**, then unzip it to a folder you will keep.
2. Double-click `setup.bat`. If it installs Python first, run it a second time.
3. The dashboard opens at http://127.0.0.1:8765. If you were given a `job-agent-pack.zip`, load it under **Add a job you found yourself**: it brings your details, jobs and resumes. Otherwise, under **My details**, load your `profile.json` or fill in the page, read it through, and press **Save**.

It uses the Chrome or Edge that you already have. On macOS or Linux, run `./setup.sh` instead.

The agent starts when you sign in to your computer, and searches every 6 hours while the computer is on. Bookmark the dashboard address.

## What it does

1. **Search.** Reads public job feeds: company boards on Greenhouse, Lever, Ashby and SmartRecruiters, plus Himalayas, Remotive and Jobicy. With a free [Adzuna](https://developer.adzuna.com/) key, added under **Settings**, it also searches many Indian job sites.
2. **Check.** Scores each job on skills, title, experience, place and pay, says why, and warns about signs of a scam such as a registration fee.
3. **Resume.** Selects and orders what is in your profile to fit the job. It never adds a skill you don't have, and it shows what the job asks for that you lack.
4. **Your permission.** The dashboard opens by itself when new jobs need your answer. Nothing is sent until you press **Apply** on a job, look at what will be sent, and press **Yes, apply to this job**.
5. **Apply.** Fills in the form, uploads the resume and submits it. If the form asks something new, the dashboard asks you once and remembers the answer.

6. **Track.** The **Applied** page lists every application with company, role, date, stage, your notes and the exact resume that was sent. The same list is kept as `Applications.xlsx` in the `JobAgent` folder.

Resumes are saved in the `JobAgent/resumes` folder in your home folder. **Open resume folder** takes you there.

## When it needs you

- **CAPTCHA, emailed code or sign-in:** the browser tab stays open with the form filled in as far as possible, and you finish it.
- **LinkedIn, Naukri, Indeed and similar sites** forbid automated applying and may lock accounts that do it. The agent doesn't search them. Add such a job by its link, and it makes the resume and opens the page for you.
- **No confirmation:** the job is shown as unconfirmed, and is not sent again unless you say so.

To check forms before they are sent, turn on **let me press the final submit button myself** under **Settings**.

## Your data

Everything personal stays in the `JobAgent` folder in your home folder. This repository is public, so never commit your profile or resumes to it. To stop the agent from starting by itself, run `.venv\Scripts\python -m jobagent autostart-off`.

## For developers

```
pip install -r requirements-dev.txt
python -m pytest
```

The tests fill in practice forms in `tests/forms` and never contact an employer. Set `JOBAGENT_BROWSER` to use a particular browser.
