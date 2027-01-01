'use client'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { csv, day, daysTo, STAGES, type Desk as Data } from '@/lib/data'
import { copy, configured, hush, load, signIn, signOut, start, useDesk } from '@/lib/store'
import { download } from '@/lib/files'
import { Ask } from './job'
import { Skills } from './skills'
import { Jobs } from './jobs'
import { Today } from './today'
import { A, Art, Badge, Icon, Logo } from './ui'

const PAGES = [['/', 'Today', 'today'], ['/jobs', 'Jobs', 'jobs'], ['/applications', 'Applications', 'sent'], ['/skills', 'Skills', 'skills'], ['/details', 'My details', 'me']] as const

export function Desk() {
  const { phase, desk, offline, toast } = useDesk(), address = usePathname()
  // The prepared page is the same for every address, so the address counts only once the page is running.
  const [here, ready] = useState(false); useEffect(() => { start(); ready(true) }, [])
  const path = here ? address : '/', id = Number(/^\/jobs\/(\d+)$/.exec(path)?.[1]) || undefined
  const part = path.startsWith('/jobs') ? '/jobs' : path === '/applications' || path === '/skills' || path === '/details' ? path : '/'
  const job = id && desk?.jobs.find(j => j.id === id), name = job ? `${job.company}, ${job.role}` : PAGES.find(p => p[0] === part)![1]
  useEffect(() => { document.title = phase === 'in' ? `${name} | Job desk` : 'Job desk' }, [name, phase])

  if (phase === 'out') return <Login />
  if (phase === 'stranger') return <Gate title="This account has no job desk" text="Sign out, then sign in with the email address that owns this website."><button className="btn main" onClick={signOut}>Sign out</button><Backup /></Gate>
  if (phase === 'broken') return <Gate title="Your jobs could not be loaded" text="The connection or the database is not answering. Try again in a minute."><button className="btn main" onClick={load}>Try again</button><Backup /></Gate>

  const count: Record<string, number> = desk ? { '/': desk.jobs.filter(j => j.status === 'needs_you').length, '/jobs': desk.jobs.filter(j => j.status === 'new').length, '/details': desk.questions.filter(q => !q.answer).length } : {}
  return <div className="shell">
    <aside><A href="/" className="brand"><Logo />Job desk</A>
      <nav aria-label="Main">{PAGES.map(([href, label, icon]) => <A key={href} href={href} aria-current={here && part === href ? 'page' : undefined}><Icon name={icon} /><span>{label}</span>{count[href] ? <b>{count[href]}</b> : null}</A>)}</nav>
      <button className="out" onClick={signOut}>Sign out</button></aside>
    <main className={part === '/jobs' ? 'full' : ''}>
      {offline && <p className="offline" role="status">You are offline, or the database is not answering. This is the last saved copy. Please don't sign out. <Backup /></p>}
      {!here || !desk ? <Skeleton /> : part === '/jobs' ? <Jobs desk={desk} id={id} /> : part === '/applications' ? <Applications desk={desk} /> : part === '/skills' ? <Skills desk={desk} /> : part === '/details' ? <Details desk={desk} /> : <Today desk={desk} />}
    </main>
    <div className="toasts" role="status">{toast && <Note key={toast.id} {...toast} />}</div>
  </div>
}

function Note({ text, bad, undo }: { text: string; bad?: boolean; undo?: () => void }) {
  useEffect(() => { const t = setTimeout(hush, 8000); return () => clearTimeout(t) }, [])
  return <div className={`toast${bad ? ' bad' : ''}`}><span>{text}</span>{undo && <button onClick={() => { hush(); undo() }}>Undo</button>}<button onClick={hush} aria-label="Close">×</button></div>
}
const Skeleton = () => <div className="loading" role="status" aria-label="Loading"><i /><i /><i /><i /></div>
const Gate = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) =>
  <main className="gate"><Art /><div className="gatebox"><Logo /><h1>{title}</h1><p>{text}</p>{children}</div></main>

/** Saves this browser's copy of everything as a file, so that a lost database can be filled again. */
function Backup() {
  const [has, set] = useState(false); useEffect(() => set(Boolean(copy())), [])
  return has && <button type="button" className="btn small" onClick={() => download(URL.createObjectURL(new Blob([copy()!], { type: 'application/json' })), 'job-desk-backup.json')}>Save my data to a file</button>
}

function Login() {
  const [email, setEmail] = useState(''), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  if (!configured) return <Gate title="Almost there" text="In Vercel, open Settings, then Environment Variables, add the two values from the setup guide, and deploy again."><></></Gate>
  return <Gate title="Job desk" text="This website is private. Sign in to see your jobs.">
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); setBad(''); setBad(await signIn(email, word)); setBusy(false) }}>
      <label><span>Email</span><input name="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label><span>Password</span><input name="password" type="password" autoComplete="current-password" required value={word} onChange={e => setWord(e.target.value)} /></label>
      {bad && <p className="problem" role="alert">{bad}</p>}
      <button className="btn main big" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button></form><Backup /></Gate>
}

function Applications({ desk }: { desk: Data }) {
  const jobs = desk.jobs.filter(j => j.status === 'submitted').sort((a, b) => (b.submitted_at ?? '').localeCompare(a.submitted_at ?? ''))
  const heard = jobs.filter(j => !['Submitted', 'No reply'].includes(j.stage ?? 'Submitted')).length
  return <>
    <header className="head"><h1>Applications</h1><p>{jobs.length ? `${jobs.length} submitted, ${heard} with a reply.` : 'Every submitted application is tracked here, with its resume, answers and stage.'}</p>
      <button className="btn" onClick={() => download(URL.createObjectURL(new Blob([csv(desk.jobs)], { type: 'text/csv;charset=utf-8' })), 'Job applications.csv')}>Download as spreadsheet</button></header>
    {jobs.length ? STAGES.map(s => { const list = jobs.filter(j => (j.stage ?? 'Submitted') === s); return list.length > 0 && (
      <section key={s}><h2>{s} <span className="soft">{list.length}</span></h2><ul className="rows">{list.map(j => (
        <li key={j.id}><A className="row" href={`/jobs/${j.id}`}><Badge name={j.company} />
          <span className="what"><strong>{j.role}</strong><span>{j.company} · submitted {j.submitted_at && day(j.submitted_at)}{j.by_owner ? ' by you' : ' by Claude'}</span>{j.note && <span className="clip">{j.note}</span>}
            {j.follow_up && !['Offer', 'Rejected'].includes(s) && <span className="when">{daysTo(j.follow_up) <= 0 ? <em className="tag due">Follow up now</em> : `Follow up ${day(j.follow_up)}`}</span>}</span></A></li>))}</ul></section>) })
      : <div className="empty"><p>Nothing submitted yet. When you or Claude submit a job, it moves here.</p><A className="btn" href="/jobs">See your jobs</A></div>}
  </>
}

function Details({ desk }: { desk: Data }) {
  const list = desk.questions.filter(q => q.job_id === null), open = list.filter(q => !q.answer), done = list.filter(q => q.answer)
  return <>
    <header className="head"><h1>My details</h1><p>Claude fills forms from this page only. Leave a question empty and Claude asks you before using it.</p></header>
    {open.length > 0 && <section><h2>Please answer</h2><div className="qs">{open.map(q => <Ask key={q.id} q={q} />)}</div></section>}
    <section><h2>Saved answers</h2><p className="soft">Changes are used for jobs you approve from now on.</p><div className="qs">{done.map(q => <Ask key={q.id} q={q} />)}</div></section>
    <section><h2>Contact details</h2><dl className="facts">{Object.entries(desk.profile!.details).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="soft">To change these, tell Claude in your project chat, because they are also on every resume.</p></section>
  </>
}
