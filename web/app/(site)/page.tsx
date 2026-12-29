import Link from 'next/link'
import { addLead, moveJob } from '../actions'
import { Badge, Form } from '@/components/client'
import { day, daysTo, deadline, getActivity, getJobs, getLeads, getQuestions, getSearches, match, time, urgent, type Job } from '@/lib/data'

export default async function Today({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const [jobs, questions, events, [search], leads, { after }] = await Promise.all([
    getJobs(), getQuestions(), getActivity(8), getSearches(), getLeads(), searchParams])
  const is = (...s: Job['status'][]) => jobs.filter(j => s.includes(j.status))
  const stuck = is('needs_you'), fresh = is('new').sort(urgent), queue = is('approved', 'applying'), sent = is('submitted')
  const open = questions.filter(q => !q.answer && q.job_id === null)
  const chase = sent.filter(j => j.follow_up && daysTo(j.follow_up) <= 0 && (j.stage === 'Submitted' || j.stage === 'Test' || j.stage === 'Interview'))
  const waiting = leads.filter(l => l.status === 'waiting').length
  const title = stuck.length ? `${stuck.length} application${stuck.length > 1 ? 's need' : ' needs'} you`
    : fresh.length ? `${fresh.length} job${fresh.length > 1 ? 's' : ''} to decide on` : 'You are all caught up'
  const talks = sent.filter(j => j.stage === 'Interview' || j.stage === 'Offer').length

  return (
    <>
      {after && <p className="flash" role="status">{after === 'approve' ? 'Approved. Claude applies on its next check.' : 'Skipped.'}</p>}
      <header className="head"><h1>{title}</h1>
        <p>{search ? `Last search ${time(search.at).replace('Today', 'today')}. ${search.looked_at} openings checked, ${search.added} added.` : 'The first search has not run yet.'}</p></header>

      <ol className="flow" aria-label="Where your jobs are">
        {([['To decide', fresh.length, '/jobs'], ['With Claude', queue.length, '/jobs?show=claude'], ['Needs you', stuck.length, '/jobs?show=needs_you'], ['Submitted', sent.length, '/applications'], ['Interview or offer', talks, '/applications']] as const)
          .map(([name, n, href]) => <li key={name}><Link href={href}><b>{n}</b>{name}</Link></li>)}
      </ol>

      {stuck.length > 0 && <section><h2>Your turn</h2>{stuck.map(j => (
        <article key={j.id} className="turn">
          <h3><Link href={`/jobs/${j.id}`}>{j.company}, {j.role}</Link></h3>
          <p>{j.needs}</p>
          <div className="acts">
            {j.needs_url
              ? <><a className="btn main" href={j.needs_url} target="_blank" rel="noopener noreferrer">Take me there</a>
                <Link className="btn" href={`/jobs/${j.id}`}>Resume and answers</Link>
                <Form action={moveJob} hidden={{ job: j.id, to: 'myself' }} button="I submitted it" confirm="Yes, it is submitted" /></>
              : <Link className="btn main" href={`/jobs/${j.id}`}>Answer now</Link>}
          </div>
        </article>))}</section>}

      <div className="cols">
        <div>
          <section>
            <div className="bar"><h2>Decide next</h2>{fresh.length > 5 && <Link href="/jobs">See all {fresh.length}</Link>}</div>
            {fresh.length ? <ul className="rows">{fresh.slice(0, 5).map(j => { const m = match(j); return (
              <li key={j.id}><Link href={`/jobs/${j.id}`} className="row">
                <Badge name={j.company} />
                <span className="what"><strong>{j.role}</strong><span>{j.company}, {j.location}</span></span>
                <span className="tags">{deadline(j) && <em className="tag due">{deadline(j)}</em>}{j.earlier_yes && <em className="tag wait">You said yes on {day(j.earlier_yes)}</em>}</span>
                {m.all > 0 && <span className="meter"><i style={{ width: `${100 * m.part}%` }} /><span>{m.have} of {m.all} keywords</span></span>}
              </Link></li>) })}</ul>
              : <p className="empty">Nothing to decide. New matches appear here after each search.</p>}
          </section>
          {chase.length > 0 && <section><h2>Follow up</h2><ul className="plain">{chase.map(j => (
            <li key={j.id}><Link href={`/jobs/${j.id}`}>{j.company}, {j.role}</Link><span>Submitted {j.submitted_at && day(j.submitted_at)}, no news yet</span></li>))}</ul></section>}
        </div>
        <div>
          {open.length > 0 && <section className="card"><h2>{open.length} question{open.length > 1 ? 's' : ''} for you</h2>
            <p>Employers often ask {open.length > 1 ? 'these' : 'this'}. Answer once and it is used on every form.</p>
            <Link className="btn" href="/details">Answer now</Link></section>}
          <section className="card"><h2>Found a job yourself?</h2>
            <Form action={addLead} button="Add" busy="Adding" className="lead">
              <label><span>Paste its link and Claude prepares it</span><input name="url" type="url" required placeholder="https://" /></label></Form>
            {waiting > 0 && <p>{waiting} link{waiting > 1 ? 's' : ''} waiting to be checked.</p>}
            {leads.filter(l => l.status === 'not suitable').slice(0, 2).map(l => <p key={l.id}><b>Not added:</b> {l.reason}</p>)}</section>
          <section><h2>What happened</h2>{events.length ? <ul className="log">{events.map(e => { const j = jobs.find(x => x.id === e.job_id); return (
            <li key={e.id}><b>{e.who}</b> {e.what[0].toLowerCase() + e.what.slice(1)}{j && <>: <Link href={`/jobs/${j.id}`}>{j.company}</Link></>}<time>{time(e.at)}</time></li>) })}</ul>
            : <p className="empty">Nothing yet.</p>}</section>
        </div>
      </div>
    </>
  )
}
