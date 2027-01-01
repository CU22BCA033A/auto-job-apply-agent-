'use client'
import { useState } from 'react'
import { ago, day, daysTo, deadline, match, NEXT_STEP, posted, SORTS, sorter, time, urgent, wanted, type Desk, type Job, type Sort } from '@/lib/data'
import { addLead, checkAgain, say, sentMyself } from '@/lib/store'
import { Decide } from './actions'
import { keep, recall } from './jobs'
import { A, Art, Badge, Closing, JobRow, Match, Sure } from './ui'

export function Today({ desk }: { desk: Desk }) {
  const { jobs, questions, activity, search, leads } = desk
  const is = (...s: Job['status'][]) => jobs.filter(j => s.includes(j.status))
  const [sort, setSort] = useState<Sort>(() => recall().sort)
  const stuck = is('needs_you').sort(sorter(sort)), fresh = is('new').sort(urgent), queue = is('approved', 'applying'), sent = is('submitted')
  const open = questions.filter(q => !q.answer && q.job_id === null), [top, ...rest] = fresh
  const chase = sent.filter(j => j.follow_up && daysTo(j.follow_up) <= 0 && ['Submitted', 'Test', 'Interview'].includes(j.stage ?? ''))
  const talks = sent.filter(j => j.stage === 'Interview' || j.stage === 'Offer').length
  const first = desk.profile!.details['First name'] ?? desk.profile!.details['Name']?.split(' ')[0]
  const unsure = wanted(desk).filter(s => !s.level).length
  const m = top && match(top)

  return <>
    <header className="head"><Art /><h1>{first ? `Hello, ${first[0].toUpperCase() + first.slice(1).toLowerCase()}` : 'Today'}</h1>
      <Searched search={search} check={activity.find(e => e.who === 'You' && e.what.startsWith('Checked '))} />
    <ol className="flow" aria-label="Where your jobs are">
      {([['To decide', fresh.length, '/jobs', ''], ['With Claude', queue.length, '/jobs?show=claude', ''], ['Needs you', stuck.length, '/jobs?show=needs_you', stuck.length ? 'due' : ''], ['Submitted', sent.length, '/applications', ''], ['Interview or offer', talks, '/applications', '']] as const)
        .map(([name, n, href, tone]) => <li key={name} className={tone}><A href={href}><b>{n}</b>{name}</A></li>)}
    </ol></header>

    <div className="cols"><div>
      <JustFound links={leads.filter(l => l.status === 'waiting' && l.reason)} />
      {stuck.length > 0 && <section><div className="listhead"><h2>Needs you</h2>
        <label><span>Sort by</span><select value={sort} onChange={e => { const s = e.target.value as Sort; setSort(s); keep({ ...recall(), sort: s }) }}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div><ul className="todo">{stuck.map(j => (
        <li key={j.id}><Badge name={j.company} /><div className="what"><strong><A href={`/jobs/${j.id}`}>{j.role}</A></strong><span>{j.company} · {j.location}</span><span className="when">{posted(j)}<Closing job={j} /></span></div>
          <div className="acts"><A className="btn main" href={`/jobs/${j.id}`}>{j.needs_url ? 'Finish it' : 'Answer'}</A>
            {j.needs_url && <Sure sure="Yes, I submitted it" onSure={() => { sentMyself(j.id).then(ok => ok && say(`${j.company} is now under Applications.`)) }}>I submitted it</Sure>}</div></li>))}</ul></section>}

      {top ? <section><h2>Decide next</h2>
        <article className="hero" key={top.id}>
          <div className="heroname"><Badge name={top.company} big /><div><h3><A href={`/jobs/${top.id}`}>{top.role}</A></h3><p>{top.company} · {top.location}</p></div><Match job={top} big /></div>
          <p className="read">{top.gap}</p>
          <p className="soft">{posted(top)}{deadline(top) && `. ${deadline(top)}`}{m.all > 0 && `. Your resume covers ${m.have} of ${m.all} keywords`}.</p>
          <Decide job={top} base={desk.profile!.resume} />
        </article>
        {rest.length > 0 && <><ul className="rows">{rest.slice(0, 4).map(j => <li key={j.id}><JobRow job={j} /></li>)}</ul>
          <p><A className="more" href="/jobs">See all {fresh.length} jobs to decide</A></p></>}</section>
        : <p className="empty">Nothing to decide. New matches appear here after each search.</p>}
    </div><div>
      {open.length > 0 && <section className="card"><h2>{open.length} question{open.length > 1 ? 's' : ''} for you</h2>
        <p>Answer once, and the answer is used on every form.</p><A className="btn" href="/details">Answer now</A></section>}
      {unsure > 0 && <section className="card"><h2>Raise your match</h2>
        <p>Jobs ask for {unsure} skills that are not on your resume. Mark the ones you know, and they are added to every job that wants them.</p><A className="btn" href="/skills">Check the skills</A></section>}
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
function Searched({ search, check }: { search: Desk['search']; check?: { at: string; what: string } }) {
  const [busy, set] = useState(false), last = [search?.at, check?.at].filter(x => x !== undefined).sort().at(-1)
  return <div className="searched"><p><strong>{last ? `Last job search: ${ago(last)}` : 'The first search has not run yet'}</strong>
    {search && <span>Claude searched {ago(search.at)}: {search.looked_at} openings, {search.added} added.</span>}
    {check && <span>You {check.what[0].toLowerCase() + seen(check.what).slice(1)}, {ago(check.at)}.</span>}</p>
    <button className="btn" disabled={busy} onClick={async () => { set(true); await checkAgain(); set(false) }}>{busy ? 'Checking company sites' : 'Check again'}</button>
    {busy && <span className="soft" role="status">This can take a minute. You can keep using the page.</span>}</div>
}

/** Openings from "Check again". They have no resume yet, because Claude has not opened them. */
function JustFound({ links }: { links: Desk['leads'] }) {
  return links.length > 0 && <section><h2>Just found <span className="soft">{links.length}</span></h2>
    <p className="soft">Claude opens each one at the next search, checks that it suits you, and prepares a resume.</p>
    <ul className="rows">{links.map(l => { const part = l.reason.split(' | '), at = part.at(-1)!.startsWith('posted ') ? part.pop()!.slice(7) : '', [title, company, ...place] = part; return (
      <li key={l.id}><a className="row" href={l.url} target="_blank" rel="noreferrer"><Badge name={company ?? title} />
        <span className="what"><strong>{title}</strong><span>{[company, ...place].filter(Boolean).join(' · ')}</span><span className="when">{at ? `Posted ${day(at)}` : 'Posting date not known'}</span></span></a></li>) })}</ul></section>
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
