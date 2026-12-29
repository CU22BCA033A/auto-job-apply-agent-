'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getJobs, STAGES, urgent } from '@/lib/data'
import { configured, signedIn, supabase } from '@/lib/supabase'

export type Result = { ok?: string; error?: string } | null
const PROBLEM = 'That was not saved. Reload the page and try again.'

export async function signIn(_: Result, form: FormData): Promise<Result> {
  if (!configured) return { error: 'The website is not connected to its database yet.' }
  const db = await supabase()
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get('email') ?? '').trim(), password: String(form.get('password') ?? ''),
  })
  if (error) return { error: error.status === 400 ? 'That email or password is not right.' : 'Sign-in is not working right now. Try again in a minute.' }
  redirect('/')
}

export async function signOut() {
  await (await supabase()).auth.signOut({ scope: 'local' })
  redirect('/login')
}

async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  const { error } = await (await signedIn()).rpc(name, args)
  revalidatePath('/', 'layout')
  // P0001 is a message written for the owner, in the migration.
  return error ? { error: error.code === 'P0001' ? `${error.message}.` : PROBLEM } : null
}

const MOVES: Record<string, string> = {
  approve: 'approve_job', skip: 'skip_job', reopen: 'reopen_job', continue: 'continue_job', myself: 'submitted_myself',
}

export async function moveJob(_: Result, form: FormData): Promise<Result> {
  const job = Number(form.get('job')), to = String(form.get('to'))
  if (!Number.isInteger(job) || !Object.hasOwn(MOVES, to)) return { error: PROBLEM }
  const bad = await call(MOVES[to], { job })
  if (bad) return bad
  if (to === 'approve' || to === 'skip') {
    const jobs = await getJobs()
    // This employer needs the owner, so stay here: the page now shows what to do.
    if (to === 'approve' && jobs.find(j => j.id === job)?.status === 'needs_you') redirect(`/jobs/${job}?after=yours`)
    // Otherwise straight on to the next job that needs an answer.
    const next = jobs.filter(j => j.status === 'new' && j.id !== job).sort(urgent)[0]
    redirect(next ? `/jobs/${next.id}?after=${to}` : `/?after=${to}`)
  }
  return { ok: 'Saved' }
}

export async function trackJob(_: Result, form: FormData): Promise<Result> {
  const stage = String(form.get('stage')), date = String(form.get('follow_up') ?? '')
  if (!(STAGES as readonly string[]).includes(stage) || (date && !/^\d{4}-\d\d-\d\d$/.test(date))) return { error: PROBLEM }
  return await call('track_job', {
    job: Number(form.get('job')), new_stage: stage, new_note: String(form.get('note') ?? ''), new_follow_up: date || null,
  }) ?? { ok: 'Saved' }
}

export async function answer(_: Result, form: FormData): Promise<Result> {
  return await call('answer_question', { question_id: Number(form.get('id')), new_answer: String(form.get('answer') ?? '') }) ?? { ok: 'Saved' }
}

export async function addLead(_: Result, form: FormData): Promise<Result> {
  const url = String(form.get('url') ?? '').trim()
  if (!/^https?:\/\/\S+\.\S+$/.test(url) || url.length > 1999) return { error: 'Paste the full link, starting with https://' }
  const { error } = await (await signedIn()).from('leads').insert({ url })
  revalidatePath('/', 'layout')
  return error ? { error: PROBLEM } : { ok: 'Added. Claude checks it on the next search.' }
}
