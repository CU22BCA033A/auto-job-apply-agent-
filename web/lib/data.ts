import { cache } from 'react'
import { signedIn } from './supabase'

export type Status = 'new' | 'approved' | 'skipped' | 'applying' | 'needs_you' | 'submitted' | 'closed'
export type Job = {
  id: number; company: string; role: string; location: string; apply_url: string; closes: string | null; gap: string
  covered: string[]; missing: string[]; keyword_source: string; status_checked: string; needs_account: boolean
  resume: { headline?: string; summary?: string }; file_name: string; earlier_yes: string | null; found_at: string
  status: Status; by_owner: boolean; needs: string | null; needs_url: string | null; proof: string | null
  submitted_at: string | null; stage: string | null; follow_up: string | null; note: string; approved_at: string | null
  approved_answers: Record<string, string> | null; all_answers: Record<string, string>
}
export type Question = { id: number; job_id: number | null; question: string; hint: string; answer: string | null }
export type Event = { id: number; at: string; who: string; what: string; job_id: number | null }

/* Turn this on only after a real employer form has been filled and checked in the cloud browser. */
export const SENDING: boolean = false
export const NEXT_STEP = SENDING ? 'Claude applies on its next check.'
  : 'Your approval is saved. Claude is not connected to employer sites yet, so nothing has been sent.'

export const STAGES = ['Submitted', 'Test', 'Interview', 'Offer', 'Rejected', 'No reply'] as const
export const LABEL: Record<Status, string> = {
  new: 'To decide', approved: 'Waiting for Claude', applying: 'Claude is applying', needs_you: 'Needs you',
  submitted: 'Submitted', skipped: 'Skipped', closed: 'Closed by employer',
}

function must<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data as T
}

export const getJobs = cache(async () =>
  must(await (await signedIn()).from('board').select('*').order('id', { ascending: false })) as Job[])
export const getQuestions = cache(async () =>
  must(await (await signedIn()).from('questions').select('id,job_id,question,hint,answer').order('sort').order('id')) as Question[])
export const getActivity = cache(async (limit: number, job?: number) => {
  let q = (await signedIn()).from('activity').select('id,at,who,what,job_id').order('at', { ascending: false }).order('id', { ascending: false }).limit(limit)
  if (job !== undefined) q = q.eq('job_id', job)
  return must(await q) as Event[]
})
export const getSearches = cache(async () =>
  must(await (await signedIn()).from('searches').select('at,looked_at,added,note').order('at', { ascending: false }).limit(1)) as
    { at: string; looked_at: number; added: number; note: string }[])
export const getLeads = cache(async () =>
  must(await (await signedIn()).from('leads').select('id,url,status,reason').order('id', { ascending: false }).limit(10)) as
    { id: number; url: string; status: string; reason: string }[])
export const getProfile = cache(async () =>
  (must(await (await signedIn()).from('profile').select('details,resume').limit(1)) as
    { details: Record<string, string>; resume: Record<string, unknown> }[])[0])

/* Dates are shown in India time, wherever the server runs. */
const TZ = 'Asia/Kolkata'
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
export const day = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00Z' : d)
  .toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ })
export const time = (d: string) => {
  const at = new Date(d), t = at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toUpperCase()
  return at.toLocaleDateString('en-CA', { timeZone: TZ }) === today() ? `Today, ${t}` : `${day(d)}, ${t}`
}
export const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5)
export const deadline = (j: Pick<Job, 'closes'>) => {
  if (!j.closes) return ''
  const n = daysTo(j.closes)
  return n < 0 ? 'Closing date has passed' : n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : `Closes ${day(j.closes)}`
}
export const isFresh = (j: Job) => Date.now() - Date.parse(j.found_at) < 864e5
export const match = (j: Job) => {
  const all = j.covered.length + j.missing.length
  return { have: j.covered.length, all, part: all ? j.covered.length / all : 0 }
}
/* Most urgent first: closing soon, then best match. */
export const urgent = (a: Job, b: Job) => {
  const k = (j: Job) => (j.closes && daysTo(j.closes) >= 0 && daysTo(j.closes) <= 7 ? daysTo(j.closes) : 99)
  return k(a) - k(b) || match(b).part - match(a).part
}
