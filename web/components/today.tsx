'use client'
import { useState, type ReactNode } from 'react'
import { ago, daysTo, deadline, match, NEXT_STEP, posted, SORTS, GOAL, percent, sorter, time, wanted, type Desk, type Job, type Sort } from '@/lib/data'
import { addLead, checkAgain, know, say, sentMyself } from '@/lib/store'
import { Decide } from './actions'
import { DAYS, keep, recall, type View } from './jobs'
import { A, Badge, Icon, Closing, JobRow, Match, Sure } from './ui'

export function Today({ desk }: { desk: Desk }) {
  const { jobs, questions, activity, search, leads } = desk
  const is = (...s: Job['status'][]) => jobs.filter(j => s.includes(j.status))
  const [view, setView] = useState(recall), change = (v: Partial<View>) => { const next = { ...view, ...v }; setView(next); keep(next) }
  const near = (at: string | null | undefined) => !view.days || (Boolean(at) && -daysTo(at!) <= view.days)
  const none = <p className="empty">No job here was posted in this time. <button className="link" onClick={() => change({ days: 0 })}>Show all</button></p>
  const waiting = is('needs_you'), undecided = is('new'), stuck = waiting.filter(j => near(j.posted)).sort(sorter(view.sort)), fresh = undecided.filter(j => near(j.posted)).sort(sorter(view.sort)), queue = is('approved', 'applying'), sent = is('submitted')
  const open = questions.filter(q => !q.answer && q.job_id === null), [top, ...rest] = fresh
  const chase = sent.filter(j => j.follow_up && daysTo(j.follow_up) <= 0 && ['Submitted', 'Test', 'Interview'].includes(j.stage ?? ''))
  const talks = sent.filter(j => j.stage === 'Interview' || j.stage === 'Offer').length
  const first = desk.profile!.details['First name'] ?? desk.profile!.details['Name']?.split(' ')[0]
  const unsure = wanted(desk).filter(s => !s.level), reached = [...undecided, ...waiting, ...queue].filter(j => percent(j) >= GOAL).length, open95 = undecided.length + waiting.length + queue.length
  const m = top && match(top)

  return <>
    <header className="head home"><h1>{first ? `Hello, ${first[0].toUpperCase() + first.slice(1).toLowerCase()}` : 'Today'}</h1>
      <Searched search={search} check={activity.find(e => e.who === 'You' && e.what.startsWith('Checked '))} />
    <ol className="flow" aria-label="Where your jobs are">
      {([['To decide', undecided.length, '/jobs', ''], ['With Claude', queue.length, '/jobs?show=claude', ''], ['Needs you', waiting.length, '/jobs?show=needs_you', waiting.length ? 'due' : ''], ['Submitted', sent.length, '/applications', ''], ['Interview or offer', talks, '/applications', '']] as const)
        .map(([name, n, href, tone]) => <li key={name} className={tone}><A href={href}><b>{n}</b>{name}</A></li>)}
    </ol></header>

    <div className="cols"><div>
      <JustFound links={leads.filter(l => l.status === 'waiting' && l.reason)} near={near} oldest={view.sort === 'oldest'} none={none} order={<Order view={view} change={change} />} />
      {waiting.length > 0 && <section><div className="listhead"><h2>Needs you</h2>
        <Order view={view} change={change} /></div>{stuck.length === 0 && none}<ul className="todo">{stuck.map(j => (
        <li key={j.id}><Badge name={j.company} /><div className="what"><strong><A href={`/jobs/${j.id}`}>{j.role}</A></strong><span>{j.company} · {j.location}</span><span className="when">{posted(j)}<Closing job={j} /></span></div>
          <div className="acts"><A className="btn main" href={`/jobs/${j.id}`}>{j.needs_url ? 'Finish it' : 'Answer'}</A>
            {j.needs_url && <Sure sure="Yes, I submitted it" onSure={() => { sentMyself(j.id).then(ok => ok && say(`${j.company} is now under Applications.`)) }}>I submitted it</Sure>}</div></li>))}</ul></section>}

      {top ? <section><div className="listhead"><h2>Decide next</h2><Order view={view} change={change} /></div>
        <article className="hero" key={top.id}>
          <div className="heroname"><Badge name={top.company} /><div><h3><A href={`/jobs/${top.id}`}>{top.role}</A></h3><p>{top.company} · {top.location}</p></div><Match job={top} /></div>
          <p className="read">{top.gap}</p>
          <p className="soft">{posted(top)}{deadline(top) && `. ${deadline(top)}`}{m.all > 0 && `. Your resume covers ${m.have} of ${m.all} keywords`}.</p>
          <Decide job={top} base={desk.profile!.resume} />
        </article>
        {rest.length > 0 && <><ul className="rows">{rest.slice(0, 4).map(j => <li key={j.id}><JobRow job={j} /></li>)}</ul>
          <p><A className="more" href="/jobs">See all {undecided.length} jobs to decide</A></p></>}</section>
        : undecided.length > 0 ? <section><div className="listhead"><h2>Decide next</h2><Order view={view} change={change} /></div>{none}</section> : <p className="empty">Nothing to decide. New matches appear here after each search.</p>}
    </div><div>
      {open.length > 0 && <section className="card"><h2>{open.length} question{open.length > 1 ? 's' : ''} for you</h2>
        <p>Answer once, and the answer is used on every form.</p><A className="btn" href="/details">Answer now</A></section>}
      {unsure.length > 0 && <section className="card"><h2>Get your resumes to {GOAL}%</h2>
        <p>{reached} of {open95} are there. These skills are missing most often. Click only the ones you really know.</p>
        <ul className="chips pick">{unsure.filter(s => s.kind === 'skill').slice(0, 8).map(s => <li key={s.name}><button type="button" title={`Asked by ${s.jobs} jobs`} onClick={() => { know(s.name, 'use').then(ok => ok && say(`${s.name} is now on ${s.jobs} resume${s.jobs > 1 ? 's' : ''}.`, { undo: () => know(s.name, null) })) }}><Icon name="plus" />{s.name}</button></li>)}</ul>
        <A className="more" href="/skills">See all {unsure.length} skills</A></section>}
      {queue.length > 0 && <section className="card"><h2>{queue.length} waiting for Claude</h2><p className="soft">{NEXT_STEP}</p>
        <ul className="plain">{queue.map(j => <li key={j.id}><A href={`/jobs/${j.id}`}>{j.company}</A><span>{j.role}</span></li>)}</ul></section>}
      {chase.length > 0 && <section className="card"><h2>Follow up</h2><ul className="plain">{chase.map(j => <li key={j.id}><A href={`/jobs/${j.id}`}>{j.company}</A><span>{j.role}</span></li>)}</ul></section>}
      <Lead waiting={leads.filter(l => l.status === 'waiting' && !l.reason).length} no={leads.filter(l => l.status === 'not suitable').slice(0, 2)} />
      <section><h2>Latest activity</h2><ul className="log">{activity.slice(0, 7).map(e => { const j = jobs.find(x => x.id === e.job_id); return (
        <li key={e.id} className={e.who === 'You' ? 'you' : ''}><b>{e.who}</b> {e.what[0].toLowerCase() + seen(e.what).slice(1)}{j && <>: <A href={`/jobs/${j.id}`}>{j.company}</A></>}<time>{time(e.at)}</time></li>) })}</ul></section>
    </div></div>
  </>
}

const seen = (what: string) => what.split(' // ')[0]
function Searched({ search, check }: { search: Desk['search']; check?: { at: string } }) {
  const [busy, set] = useState(false), last = [search?.at, check?.at].filter(x => x !== undefined).sort().at(-1)
  return <div className="searched"><p role="status">{busy ? <><span>Searching company sites</span><strong>This can take a minute</strong></>
    : <><span>Last search</span><strong title={last && time(last)}>{last ? ago(last) : 'Not yet'}</strong></>}</p>
    <button className="btn" disabled={busy} onClick={async () => { set(true); await checkAgain(); set(false) }}>Search now</button></div>
}

/** Sorts and filters every list on this page by the posting date. The choice is remembered. */
const Order = ({ view, change }: { view: View; change: (v: Partial<View>) => void }) => <span className="order">
  <select aria-label="Sort by" value={view.sort} onChange={e => change({ sort: e.target.value as Sort })}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
  <select aria-label="Posted" value={view.days} onChange={e => change({ days: Number(e.target.value) })}>{Object.entries(DAYS).map(([k, v]) => <option key={k} value={k}>{k === '0' ? 'Any date' : v}</option>)}</select></span>

/** Openings from "Search now". They have no resume yet, because Claude has not opened them. */
function JustFound({ links, near, oldest, none, order }: { links: Desk['leads']; near: (at: string | null) => boolean; oldest: boolean; none: ReactNode; order: ReactNode }) {
  const all = links.map(l => { const part = l.reason.split(' | '), at = part.at(-1)!.startsWith('posted ') ? part.pop()!.slice(7) : null, [title, company, ...rest] = part; return { ...l, at, title, company, rest } })
  // Links without a posting date always come last.
  const list = all.filter(l => near(l.at)).sort((a, b) => !a.at || !b.at ? Number(!a.at) - Number(!b.at) : oldest ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at))
  return all.length > 0 && <section><div className="listhead"><h2>Just found <span className="soft">{all.length}</span></h2>{order}</div>
    <p className="soft">Claude opens each one at the next search, checks that it suits you, and prepares a resume.</p>
    {list.length === 0 && none}<ul className="rows">{list.map(l => (
      <li key={l.id}><a className="row" href={l.url} target="_blank" rel="noreferrer"><Badge name={l.company ?? l.title} />
        <span className="what"><strong>{l.title}</strong><span>{[l.company, ...l.rest].filter(Boolean).join(' · ')}</span><span className="when">{posted({ posted: l.at })}</span></span></a></li>))}</ul></section>
}

function Lead({ waiting, no }: { waiting: number; no: { id: number; reason: string }[] }) {
  const [link, set] = useState('')
  return <section className="card"><h2>Found a job yourself?</h2>
    <form className="lead" onSubmit={e => { e.preventDefault(); const v = link.trim()
      if (!/^https?:\/\/\S+\.\S+$/.test(v) || v.length > 1999) return say('Paste the full link, starting with https://', { bad: true })
      set(''); addLead(v).then(ok => ok && say('Added. Claude checks it on the next search.')) }}>
      <label><span>Paste its link and Claude prepares it</span><input type="url" required placeholder="https://" value={link} onChange={e => set(e.target.value)} /></label>
      <button className="btn">Add job</button></form>
    {waiting > 0 && <p className="soft">{waiting} link{waiting > 1 ? 's' : ''} waiting to be checked.</p>}
    {no.map(l => <p key={l.id}><b>Not added:</b> {l.reason}</p>)}</section>
}
