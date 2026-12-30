# Job desk

A private website for one person's job search. Claude adds matching jobs with a resume for each. The owner approves or skips, Claude applies to the approved ones, and every application is tracked.

Built with Next.js, on a Supabase database. The browser loads everything in one request (`desk()` in the database), keeps a copy, and makes the resumes and the spreadsheet itself, so pages open without waiting for a server. No personal detail is in this repository: jobs, answers and resumes stay in the database, behind the owner's sign-in.

## Put it online

**1. Create your sign-in, in Supabase.** Open your project, then **Authentication > Users > Add user > Create new user**. Use the email address stored as the owner, choose a password, and leave **Auto Confirm User** ticked.

**2. Import the repository in Vercel.** Choose **Add New > Project**, pick this repository, and set:

| Setting | Value |
|---|---|
| Root Directory | `web` |
| Framework Preset | Next.js (found by itself) |

**3. Add two Environment Variables** on the same screen, from Supabase **Project Settings > API Keys**:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your project's URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the key that starts with `sb_publishable_` |

Both are safe to use in a website. Never add the secret key: the website doesn't need it.

**4. Press Deploy**, open the address, and sign in.

## How an application moves

`new` → the owner approves → `approved` → `applying` → `submitted`

- The database refuses to start or record an application without an approval, and only the signed-in owner can create one.
- An approval stores the exact answers and resume the owner saw. Those are what gets sent.
- `SENDING` in `lib/data.ts` says whether Claude submits approved jobs by itself. It only changes the wording on the site, so keep it true to what happens.
- `needs_you` stops for the owner: a question on the job page, or a link to the employer's page for a sign-in or CAPTCHA.
- Jobs marked `needs_account` go straight to `needs_you` on approval.

[RUNBOOK.md](RUNBOOK.md) has the steps Claude follows.

## Work on it

```
cp .env.example .env.local   # then fill in the two values
npm install
npm run dev
npm run check && npm test && npm run build
```

`supabase/migrations` holds the database. For a new project, run those files, then `insert into private.owner (email) values ('you@example.com');`.
