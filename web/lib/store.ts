'use client'
// The whole desk is loaded once, kept in this browser, and refreshed quietly.
// Pages and buttons use that copy, so nothing on screen waits for a server.
import { createBrowserClient } from '@supabase/ssr'
import { useSyncExternalStore } from 'react'
import type { Desk, Job, Level } from './data'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(url && key)
// keepalive: a press is still saved when the page is closed right after it.
const db = () => createBrowserClient(url!, key!, { global: { fetch: (to, how) => fetch(to, { ...how, keepalive: how?.method === 'POST' }) } })

export type Toast = { text: string; bad?: boolean; undo?: () => void; id: number }
type State = { phase: 'start' | 'out' | 'in' | 'stranger' | 'broken'; desk: Desk | null; offline: boolean; toast: Toast | null }
const START: State = { phase: 'start', desk: null, offline: false, toast: null }
let state = START
const heard = new Set<() => void>()
const set = (s: Partial<State>) => { state = { ...state, ...s }; heard.forEach(f => f()) }
export const useDesk = () => useSyncExternalStore(f => { heard.add(f); return () => heard.delete(f) }, () => state, () => START)

const KEEP = 'job-desk'
const keep = (desk: Desk | null) => { try { if (desk) localStorage.setItem(KEEP, JSON.stringify(desk)); else localStorage.removeItem(KEEP) } catch {} }
// Only the Sign out button deletes this browser's copy, because it can be the last one when the database is lost.
let leaving = false
const signedOut = () => { if (leaving) keep(null); set({ phase: 'out', desk: null, offline: false }) }

let changes = 0, saving = 0
export async function load() {
  const seen = changes
  try {
    const { data: { session }, error: lost } = await db().auth.getSession()
    if (!session) { if (lost && lost.name === 'AuthRetryableFetchError') throw lost; return signedOut() }
    const { data, error, status } = await db().rpc('desk')
    if (status === 401) return signedOut()
    if (error) throw error
    if (seen !== changes || saving) return // something was pressed meanwhile, so this copy is already old
    const desk = data as Desk
    if (!desk.profile) { return set({ phase: 'stranger', desk: null }) }
    keep(desk); set({ phase: 'in', desk, offline: false })
  } catch { set(state.desk ? { offline: true } : { phase: 'broken' }) }
}

let started = false
export function start() {
  if (started) return
  started = true
  if (!configured) return set({ phase: 'out' })
  if (/(^|;\s*)sb-[^=]*-auth-token/.test(document.cookie)) try {
    const desk = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as Desk | null
    if (desk?.profile && Array.isArray(desk.jobs) && Array.isArray(desk.skills)) set({ phase: 'in', desk })
  } catch {}
  db().auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') signedOut() })
  load()
  const look = () => { if (document.visibilityState === 'visible' && state.phase !== 'out') load() }
  setInterval(look, 60_000)
  document.addEventListener('visibilitychange', look)
  window.addEventListener('online', look)
}

export async function signIn(email: string, password: string) {
  const { error } = await db().auth.signInWithPassword({ email: email.trim(), password })
  if (error) return error.status === 400 ? 'That email or password is not right.' : 'Sign-in is not working right now. Try again in a minute.'
  await load(); return ''
}
export async function signOut() { leaving = true; await db().auth.signOut({ scope: 'local' }); signedOut(); leaving = false }
export const copy = () => { try { return localStorage.getItem(KEEP) } catch { return null } }

let toasts = 0
export const say = (text: string, more: Partial<Toast> = {}) => set({ toast: { text, id: ++toasts, ...more } })
export const hush = () => set({ toast: null })

/** Shows the change at once, saves it, and puts things back if it could not be saved. */
async function save(change: (d: Desk) => Desk, send: () => PromiseLike<{ error: { code?: string; message: string } | null }>) {
  const before = state.desk!
  changes++; saving++
  set({ desk: change(before) })
  let problem = ''
  try {
    const { error } = await send()
    // P0001 is a message written for the owner, in the database rules.
    if (error) problem = error.code === 'P0001' ? `${error.message}.` : 'That was not saved. Try again.'
  } catch { problem = 'That was not saved, because the connection dropped. Try again.' }
  saving--; changes++
  if (problem) { set({ desk: before }); say(problem, { bad: true }) } else keep(state.desk)
  load()
  return !problem
}
const job = (id: number, f: (j: Job) => Partial<Job>) => (d: Desk): Desk => ({ ...d, jobs: d.jobs.map(j => (j.id === id ? { ...j, ...f(j) } : j)) })
const call = (name: string, args: Record<string, unknown>) => () => db().rpc(name, args)
const now = () => new Date().toISOString()

export const approve = (id: number) => save(job(id, j => ({
  status: j.needs_account ? 'needs_you' : 'approved', approved_at: now(), approved_answers: j.all_answers, approved_resume: j.resume, approved_base: null,
  needs: j.needs_account ? 'This one needs you. Your resume and answers are ready below.' : null,
  needs_url: j.needs_account ? j.apply_url : null,
})), call('approve_job', { job: id }))
const undone = { approved_at: null, approved_answers: null, approved_resume: null, approved_base: null, needs: null, needs_url: null }
export const skip = (id: number) => save(job(id, () => ({ ...undone, status: 'skipped' })), call('skip_job', { job: id }))
export const reopen = (id: number) => save(job(id, () => ({ ...undone, status: 'new', by_owner: false, submitted_at: null, stage: null, follow_up: null })), call('reopen_job', { job: id }))
export const carryOn = (id: number) => save(job(id, () => ({ status: 'approved', needs: null, needs_url: null })), call('continue_job', { job: id }))
export const sentMyself = (id: number) => save(job(id, () => ({ status: 'submitted', by_owner: true, submitted_at: now(), stage: 'Submitted', needs: null, needs_url: null })), call('submitted_myself', { job: id }))
export const track = (id: number, stage: string, note: string, follow_up: string | null) =>
  save(job(id, () => ({ stage, note, follow_up })), call('track_job', { job: id, new_stage: stage, new_note: note, new_follow_up: follow_up }))
export const reply = (id: number, text: string) =>
  save(d => ({ ...d, questions: d.questions.map(q => (q.id === id ? { ...q, answer: text.trim() || null } : q)) }), call('answer_question', { question_id: id, new_answer: text }))
export const know = (name: string, level: Level | null) =>
  save(d => ({ ...d, skills: d.skills.map(s => (s.name === name ? { ...s, level } : s)) }), call('answer_skill', { skill: name, answer: level }))
export const newResume = (id: number) =>
  save(job(id, j => ({ approved_resume: j.resume, approved_base: null, approved_at: now() })), call('approve_new_resume', { job: id }))
export const addLead = (link: string) =>
  save(d => ({ ...d, leads: [{ id: -Date.now(), url: link, status: 'waiting', reason: '' }, ...d.leads] }), () => db().from('leads').insert({ url: link }))
/** Looks through the company career sites now. New openings wait as links until Claude has opened them. */
export async function checkAgain() {
  try {
    const { data: { session } } = await db().auth.getSession()
    if (!session) return signedOut()
    const r = await fetch('/api/check', { method: 'POST', headers: { authorization: `Bearer ${session.access_token}` } }), a = await r.json()
    if (!r.ok) return say(a.text, { bad: true })
    await load()
    say(a.added ? `${a.added} new job${a.added === 1 ? '' : 's'} found on ${a.sites} company sites.` : `Nothing new on ${a.sites} company sites. ${a.seen} openings checked.`)
  } catch { say('The check did not finish. Try again in a minute.', { bad: true }) }
}
