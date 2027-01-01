# What Claude does on each run

Work through the database connector. Never insert into `approvals`, never change `answers` typed by the owner, and never put personal details in this repository.

## 1. Apply to approved jobs

`SENDING` in `lib/data.ts` is true while an hourly schedule runs these steps. Set it to false if that schedule stops, because the website then says that nothing is sent. `ownerStep` in the same file lists the sites whose last step only the owner can do.

```sql
select a.job_id, j.company, j.role, p.apply_url, p.approved_at, p.answers, p.resume, j.file_name,
  (select details from profile) details,
  (select jsonb_object_agg(question, answer) from questions q where q.job_id = a.job_id and answer is not null) extra
from applications a join approvals p using (job_id) join jobs j on j.id = a.job_id
where a.status = 'approved' order by j.closes nulls last, p.approved_at;
```

For each one, on its own:

1. Claim it: `update applications set status = 'applying' where job_id = X and status = 'approved' returning job_id;`. No row back means stop: it was withdrawn or is already being handled.
2. Write the resume with `node web/scripts/resume.mjs`, and `job.json` as described in `jobagent/cloud.py`. Its `answers` are the approved ones plus `extra`.
3. Run `python -m jobagent.cloud job.json --send` once, and look at the screenshot.
4. Record what happened, and add a line to `activity` with `who = 'Claude'`:

| Result | Set |
|---|---|
| `applied` | `status = 'submitted', proof = <the words on the page>` |
| `needs_answers` | insert each question into `questions` with the `job_id`, then `status = 'needs_you', needs = <one sentence>` and no `needs_url` |
| `needs_you` | `status = 'needs_you', needs = <what to do>, needs_url = <the exact page>` |
| `check` | the same, and `needs` says that it may already be sent, so check email first |
| `closed` | `status = 'closed'`, and say so in `jobs.status_checked` |
| `failed`, nothing sent | `status = 'approved'` to try later. After two failures, `needs_you` with the link |

Known sites (checked 31 December 2026): Lever, Greenhouse and Workable forms can be filled. Keka and Kratikal's Zoho form end in a picture CAPTCHA, and SmartRecruiters blocks automated browsers, so those become `needs_you` with the link. Look at the screenshot without `--send` first, and compare every filled field with the approval: sites pre-fill places from the internet connection.

Never send the same job twice. Never solve a CAPTCHA, sign in, create an account, accept terms the owner has not seen, or guess an answer.

A job left on `applying` for over an hour was interrupted. Treat it as `check`, not as `approved`.

## 2. Links the owner added

Check each row in `leads` with `status = 'waiting'`. Add the job, or set `not suitable` with a short reason. A link whose `reason` holds ` | ` came from the **Check again** button, which reads the public job lists in `lib/boards.js`: a title and place that fit, and at most 1 year asked when the text names years. Open each one before you add it. The `activity` row of a check names the sites that gave no answer after `//`: repair or remove them in `lib/boards.js`.

## 3. Search

Look for new entry-level openings, open the employer's page for each, and insert good ones into `jobs` with the next free `id`. `answers` holds only what differs from the general `questions`. `resume` holds `headline`, `summary`, and the order of `skills`, `intern`, `forage` and `projects` by their keys in `profile.resume`. State only what the profile supports. Set `needs_account` when the site only accepts signed-in applicants. Set `posted` to the date the employer or a job site first showed the job, and leave it empty when only an "updated" date is known.

`covered` and `missing` hold the job's keywords. Every covered one must stand on the resume word for word: put those that the profile proves but words differently in `resume.keys`, shown as Core Skills. In `missing`, use the names already in `skills`, and ` / ` between alternatives (`Docker / Kubernetes`). New names are added to `skills` by themselves. Then set `kind` to `cert` for certificates, or to `fact` for things that are not a skill, such as years of work.

Only the owner answers `skills`. A confirmed skill joins every resume that needs it, through the `board` view. An approved job keeps the approved resume until the owner accepts the new one.

Finish with one row in `searches`: how many were looked at and how many were added.
