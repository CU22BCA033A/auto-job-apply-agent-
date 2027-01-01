import { key, label, scan } from '@/lib/boards'

export const maxDuration = 120
const db = process.env.NEXT_PUBLIC_SUPABASE_URL, pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const say = (text: string, status: number) => Response.json({ text }, { status })
const WAIT = 10 // minutes between checks, so that the companies' sites are not asked too often

/** Runs with the owner's own sign-in, so the database rules decide what it can read and add. */
export async function POST(req: Request) {
  const auth = req.headers.get('authorization')
  if (!db || !pub || !auth) return say('Please sign in again.', 401)
  const ask = (path: string, body?: unknown) => fetch(`${db}/rest/v1/${path}`, {
    cache: 'no-store', method: body ? 'POST' : 'GET', headers: { apikey: pub, authorization: auth, 'content-type': 'application/json', prefer: 'return=minimal' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const since = new Date(Date.now() - WAIT * 6e4).toISOString()
  const got = await Promise.all(['profile?select=only_one', 'jobs?select=apply_url', 'leads?select=url', `activity?select=at&who=eq.You&what=like.Checked*&at=gt.${since}&limit=1`].map(p => ask(p)))
  if (got.some(r => !r.ok)) return say(got.some(r => r.status === 401) ? 'Please sign in again.' : 'The database is not answering. Try again in a minute.', got.some(r => r.status === 401) ? 401 : 502)
  const [me, jobs, leads, last] = await Promise.all(got.map(r => r.json()))
  if (!me.length) return say('Only the owner can do this.', 403)
  if (last.length) return say(`You checked a few minutes ago. Try again ${WAIT} minutes after that.`, 429)

  const r = await scan(), known = new Set([...jobs.map((j: { apply_url: string }) => key(j.apply_url)), ...leads.map((l: { url: string }) => key(l.url))])
  if (!r.sites) return say('No company site answered. Try again later.', 502)
  // The page shows 10 links, so the newest come first and the rest wait for the next check.
  const fresh = r.jobs.filter(j => !known.has(key(j.url)) && known.add(key(j.url))).slice(0, 8)
  if (r.failed.length) console.warn('No answer from', r.failed.join(', '))
  const ok = !fresh.length || (await ask('leads', fresh.map(j => ({ url: j.url, reason: label(j) })))).ok
  if (!ok) return say('New jobs were found, but they could not be saved. Try again.', 502)
  // The page hides what follows "//". It tells Claude which sites in lib/boards.js to repair.
  await ask('activity', { who: 'You', what: `Checked ${r.sites} company sites again: ${r.seen} openings, ${fresh.length} new${r.failed.length ? ` // no answer: ${r.failed.join(', ')}` : ''}` })
  return Response.json({ sites: r.sites, seen: r.seen, added: fresh.length, failed: r.failed })
}
