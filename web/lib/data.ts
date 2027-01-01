export type Status = 'new' | 'approved' | 'skipped' | 'applying' | 'needs_you' | 'submitted' | 'closed'
export type Order = { headline?: string; summary?: string; [k: string]: unknown }
export type Job = {
  id: number; company: string; role: string; location: string; apply_url: string; closes: string | null; posted: string | null; gap: string
  covered: string[]; missing: string[]; status_checked: string; needs_account: boolean
  resume: Order; approved_resume: Order | null; approved_base: unknown; file_name: string; earlier_yes: string | null; found_at: string
  status: Status; by_owner: boolean; needs: string | null; needs_url: string | null; proof: string | null
  submitted_at: string | null; stage: string | null; follow_up: string | null; note: string; approved_at: string | null
  approved_answers: Record<string, string> | null; all_answers: Record<string, string>
}
export type Question = { id: number; job_id: number | null; question: string; hint: string; answer: string | null }
export type Level = 'use' | 'basics' | 'no'
export type Skill = { name: string; kind: 'skill' | 'cert'; level: Level | null }
export type Event = { id: number; at: string; who: string; what: string; job_id: number | null }
export type Desk = {
  profile: { details: Record<string, string>; resume: unknown } | null
  jobs: Job[]; skills: Skill[]; questions: Question[]; activity: Event[]
  search: { at: string; looked_at: number; added: number; note: string } | null
  leads: { id: number; url: string; status: string; reason: string }[]
}

/* True while a schedule picks up approved jobs and sends them, as in RUNBOOK.md. */
export const SENDING: boolean = true
export const NEXT_STEP = SENDING ? 'Claude checks for approved jobs every hour, and sends the ones it can.'
  : 'Automatic sending is paused right now, so nothing is being sent.'

/** Sites whose last step only a person can do, found by trying their forms. Empty when Claude can try the whole form. */
export const ownerStep = (j: Pick<Job, 'company' | 'apply_url' | 'needs_account'>) => {
  const host = /^https?:\/\/([^/?#]+)/.exec(j.apply_url)?.[1] ?? '', at = (h: string) => host === h || host.endsWith(`.${h}`)
  if (at('keka.com') || (at('zohorecruit.in') && j.company === 'Kratikal')) return `The ${j.company} form ends with a picture check (CAPTCHA) that only you can do.`
  if (at('smartrecruiters.com')) return `The ${j.company} site doesn't let Claude fill in its form.`
  if (at('o2intel.com') || at('inspiredinfotech.com')) return `${j.company} takes applications by email, so you send this one yourself.`
  if (at('sechire.net')) return `Claude could not open the ${j.company} form.`
  return j.needs_account ? `${j.company} only takes applications from your own account.` : ''
}

export const STAGES = ['Submitted', 'Test', 'Interview', 'Offer', 'Rejected', 'No reply'] as const
export const LABEL: Record<Status, string> = {
  new: 'To decide', approved: 'Waiting for Claude', applying: 'Claude is applying', needs_you: 'Needs you',
  submitted: 'Submitted', skipped: 'Skipped', closed: 'Closed by employer',
}
export const TONE: Record<Status, string> = { new: '', approved: 'wait', applying: 'wait', needs_you: 'due', submitted: 'done', skipped: '', closed: '' }

/* Dates are shown in India time, wherever the browser is. */
const TZ = 'Asia/Kolkata'
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
export const day = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00Z' : d)
  .toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ })
export const time = (d: string) => {
  const at = new Date(d), t = at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toUpperCase()
  return at.toLocaleDateString('en-CA', { timeZone: TZ }) === today() ? `today, ${t}` : `${day(d)}, ${t}`
}
export const ago = (d: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(d)) / 6e4)), h = Math.floor(m / 60), n = Math.floor(h / 24)
  const say = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'} ago`
  return m < 1 ? 'just now' : m < 60 ? say(m, 'minute') : h < 24 ? say(h, 'hour') : say(n, 'day')
}
export const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5)
export const deadline = (j: Pick<Job, 'closes'>) => {
  if (!j.closes) return ''
  const n = daysTo(j.closes)
  return n < 0 ? 'Closing date has passed' : n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : `Closes ${day(j.closes)}`
}
export const posted = (j: Pick<Job, 'posted'>) => {
  if (!j.posted) return 'Posting date not known'
  const n = -daysTo(j.posted)
  return `Posted ${day(j.posted)}, ${n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}`
}
export const isFresh = (j: Job) => Date.now() - Date.parse(j.found_at) < 864e5
export const match = (j: Job) => {
  const all = j.covered.length + j.missing.length
  return { have: j.covered.length, all, part: all ? j.covered.length / all : 0 }
}
export const percent = (j: Job) => Math.round(100 * match(j).part)
export const GOAL = 95
/** What stands between this resume and the goal: how many more skills the owner must know, and what no click can give. */
export const toGoal = (j: Pick<Job, 'covered' | 'missing'>, skills: Skill[]) => {
  const all = j.covered.length + j.missing.length, need = Math.max(0, Math.ceil(all * GOAL / 100) - j.covered.length)
  const open = (n: string) => { const s = skills.find(x => x.name === n); return s?.kind === 'skill' && s.level !== 'no' }
  const stuck = j.missing.filter(m => !m.split(' / ').some(open))
  return { need, stuck, best: all ? Math.round(100 * (all - stuck.length) / all) : 0, can: j.missing.length - stuck.length >= need }
}
const live = (j: Job) => ['new', 'approved', 'needs_you'].includes(j.status)
/** Skills that open jobs still miss, the most wanted first. */
export const wanted = (d: Pick<Desk, 'jobs' | 'skills'>) => {
  const jobs = new Map<string, number>()
  for (const j of d.jobs) if (live(j)) for (const n of new Set([...j.covered, ...j.missing.flatMap(m => m.split(' / '))])) jobs.set(n, (jobs.get(n) ?? 0) + 1)
  return d.skills.filter(s => jobs.has(s.name)).map(s => ({ ...s, jobs: jobs.get(s.name) ?? 0 }))
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name))
}
/** An approved job keeps its old resume until the owner accepts the newer one. */
export const newerResume = (j: Job) => ['approved', 'needs_you'].includes(j.status) && j.approved_resume !== null && JSON.stringify(j.approved_resume) !== JSON.stringify(j.resume)
/** Most urgent first: closing soon, then best match. */
export const urgent = (a: Job, b: Job) => {
  const k = (j: Job) => (j.closes && daysTo(j.closes) >= 0 && daysTo(j.closes) <= 7 ? daysTo(j.closes) : 99)
  return k(a) - k(b) || match(b).part - match(a).part
}
export const SORTS = { newest: 'Newest posted first', oldest: 'Oldest posted first', added: 'Newest added first', urgent: 'Closing soon, then best match', match: 'Best match first' }
export type Sort = keyof typeof SORTS
/** Jobs without a posting date always come after the dated ones. */
export const sorter = (s: Sort) => (a: Job, b: Job) => {
  if (s === 'urgent') return urgent(a, b)
  if (s === 'match') return match(b).part - match(a).part
  if (s === 'added') return b.found_at.localeCompare(a.found_at) || b.id - a.id
  if (!a.posted || !b.posted) return Number(!a.posted) - Number(!b.posted) || b.id - a.id
  return (s === 'newest' ? b.posted.localeCompare(a.posted) : a.posted.localeCompare(b.posted)) || b.id - a.id
}
export const PLACES = { any: 'Anywhere', bengaluru: 'Bengaluru', remote: 'Remote', other: 'Other cities' }
export type Place = keyof typeof PLACES
export const inPlace = (j: Pick<Job, 'location'>, p: Place) => {
  const blr = /bengaluru|bangalore/i.test(j.location), far = /remote|anywhere/i.test(j.location)
  return p === 'any' || (p === 'bengaluru' ? blr : p === 'remote' ? far : !blr && !far)
}

// A leading =, +, - or @ would run as a formula in a spreadsheet.
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }
export const csv = (jobs: Job[]) => '\ufeff' + [
  ['Company', 'Role', 'Location', 'Posted', 'Status', 'Stage', 'Submitted on', 'Submitted by', 'Follow up on', 'Keywords covered', 'Keywords in job', 'Notes', 'Resume', 'Link'],
  ...jobs.map(j => [j.company, j.role, j.location, j.posted, LABEL[j.status], j.stage, j.submitted_at?.slice(0, 10),
    j.status === 'submitted' ? (j.by_owner ? 'You' : 'Claude') : '', j.follow_up, j.covered.length, j.covered.length + j.missing.length, j.note, `${j.file_name}.pdf`, j.apply_url]),
].map(r => r.map(cell).join(',')).join('\r\n')
