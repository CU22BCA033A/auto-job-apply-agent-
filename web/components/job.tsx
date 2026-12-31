'use client'
import { useState } from 'react'
import { day, match, newerResume, NEXT_STEP, ownerStep, percent, posted, SENDING, STAGES, time, type Desk, type Job, type Question } from '@/lib/data'
import { carryOn, newResume, reopen, reply, say, sentMyself, skip, track } from '@/lib/store'
import { saveResume, useResume } from '@/lib/files'
import { Decide } from './actions'
import { Paper } from './paper'
import { Know } from './skills'
import { A, Badge, Closing, Copy, Icon, Match, Status, Sure } from './ui'

export function JobView({ desk, job: j, next }: { desk: Desk; job: Job; next: () => void }) {
  const base = desk.profile!.resume, pdf = useResume(j, base), m = match(j)
  const asks = desk.questions.filter(q => q.job_id === j.id && !q.answer), general = desk.questions.filter(q => q.job_id === null && !q.answer).length
  const events = desk.activity.filter(e => e.job_id === j.id).slice(0, 30), own = j.approved_resume ?? j.resume
  const names = new Set(j.missing.flatMap(k => k.split(' / '))), can = desk.skills.filter(s => names.has(s.name)), known = new Set(can.map(s => s.name))
  const rest = j.missing.filter(k => !k.split(' / ').some(n => known.has(n)))
  const get = () => { saveResume(j, base).catch(() => say('The resume could not be made. Try again.', { bad: true })) }
  const mine = (text: string) => <Sure sure="Yes, I submitted it" onSure={() => { sentMyself(j.id).then(ok => ok && say(`${j.company} is now under Applications.`)) }}>{text}</Sure>
  const back = (text: string) => <button className="btn" onClick={() => reopen(j.id)}>{text}</button>
  const pass = <button className="btn" onClick={() => { skip(j.id).then(ok => ok && say(`Skipped ${j.company}.`, { undo: () => reopen(j.id) })) }}>Skip</button>
  const there = (href: string) => <a className="btn main" href={href} target="_blank" rel="noopener noreferrer">Open their page</a>

  return <article className="job">
    <A href="/jobs" className="back"><Icon name="back" />All jobs</A>
    <header><Badge name={j.company} big /><div><h1>{j.role}</h1><p>{j.company} · {j.location}</p>
      <p className="when">{posted(j)}<Closing job={j} /><Status job={j} /></p></div><Match job={j} big /></header>

    {j.status === 'new' && <section className="panel"><h2>Should Claude apply for you?</h2>
      <p>{j.needs_account
        ? `${ownerStep(j)} One press saves your resume and opens their page, and your answers stay here to copy.`
        : ownerStep(j) ? `${ownerStep(j)} After you approve, open their page from here and finish it with this resume and these answers.`
        : !SENDING ? `Approving allows Claude to send this resume and these answers to ${j.company}. Claude is not connected to employer sites yet, so it waits until then, or you can submit it yourself.`
          : `Approving lets Claude send this resume and these answers to ${j.company}. If their site stops Claude, you get a link to finish it.`}</p>
      {j.earlier_yes && <p><b>You said yes on {day(j.earlier_yes)}</b>, before Claude could submit. Approve it again to go ahead.</p>}
      {general > 0 && <p>{general} of your <A href="/details">general questions</A> {general > 1 ? 'have' : 'has'} no answer yet.</p>}
      <Decide job={j} base={base} then={next} /></section>}

    {j.status === 'approved' && <section className="panel"><h2>Approved{j.approved_at && ` ${time(j.approved_at)}`}</h2>
      <p>{ownerStep(j) ? `${ownerStep(j)} Download the resume here, and submit it on their page with the answers below.` : NEXT_STEP} {!SENDING && "If you don't want to wait, submit it yourself with the resume and answers here."}</p>
      <div className="acts">{(!SENDING || ownerStep(j)) && there(j.apply_url)}{mine('I submitted it')}{back('Take back my approval')}</div></section>}
    {j.status === 'applying' && <section className="panel"><h2>Claude is applying now</h2><p>This page updates by itself when it is done.</p></section>}

    {j.status === 'needs_you' && <section className="panel turn"><h2>Your turn</h2>
      {j.needs_url ? <>{ownerStep(j) && <p>{ownerStep(j)}</p>}<ol className="steps"><li><button className="link" onClick={get}>Download your resume</button> for this job.</li><li>Open {j.company}'s page, and fill it in with the answers below.</li><li>Submit it there, then press "I submitted it" here.</li></ol>
        <div className="acts">{there(j.needs_url)}{mine('I submitted it')}{pass}</div></>
        : <><p>{j.needs}</p><p>{asks.length ? 'Answer below, then let Claude continue.' : 'Everything is answered. Claude can continue.'}</p>{asks.map(q => <Ask key={q.id} q={q} />)}
          <div className="acts">{asks.length === 0 && <button className="btn main" onClick={() => carryOn(j.id)}>Continue applying</button>}{pass}</div></>}</section>}

    {j.status === 'submitted' && <section className="panel"><h2>Submitted {j.submitted_at && day(j.submitted_at)}{j.by_owner ? ' by you' : ' by Claude'}</h2>
      {j.proof && <p><b>Their page said:</b> {j.proof}</p>}<Track j={j} />{j.by_owner && <div className="acts">{back('It was not submitted after all')}</div>}</section>}
    {j.status === 'skipped' && <section className="panel"><h2>You skipped this job</h2><div className="acts">{back('Bring it back')}</div></section>}
    {j.status === 'closed' && <section className="panel"><h2>The employer closed this job</h2></section>}
    {asks.length > 0 && !['skipped', 'needs_you'].includes(j.status) && <section className="panel"><h2>This form asks</h2>{asks.map(q => <Ask key={q.id} q={q} />)}</section>}

    {newerResume(j) && <section className="panel"><h2>A better resume is ready</h2>
      <p>You approved an older version. The new one uses more of the words in this job's description, and matches {m.have} of {m.all} keywords.</p>
      <div className="acts"><button className="btn main" onClick={() => { newResume(j.id).then(ok => ok && say(`${j.company} now gets the new resume.`)) }}>Use the new resume</button></div></section>}

    {m.all > 0 && <section><h2>Resume match: {percent(j)}%</h2><div className="bar" aria-hidden="true"><i style={{ width: `${percent(j)}%` }} /></div>
      <p>{m.have} of the {m.all} keywords in this job are on your resume. This is our own count, because employers don't publish their scores.</p>
      <ul className="chips">{j.covered.map(k => <li key={k}>{k}</li>)}</ul>
      {j.missing.length > 0 && <><h3>Not on your resume yet</h3>{can.length > 0 && <><p className="soft">Mark what you know, and it goes on this resume at once. Employers ask about these in interviews, so choose what you can explain.</p>
        <ul className="know">{can.map(s => <Know key={s.name} skill={s} />)}</ul></>}
        {rest.length > 0 && <ul className="chips no">{rest.map(k => <li key={k}>{k}</li>)}</ul>}</>}</section>}

    <section className="sheet"><div><h2>Resume for this job</h2></div>
      <div className="acts"><a className="btn" href={pdf} target="_blank" aria-disabled={!pdf}>Read the PDF</a><button className="btn" onClick={get}>Download</button></div>
      <Paper base={j.approved_base ?? base} job={own} words={j.covered} /></section>

    {j.gap && <section><h2>Good to know</h2><p className="read">{j.gap}</p>{j.status_checked && <p className="read soft">{j.status_checked}</p>}
      <p><a href={j.apply_url} target="_blank" rel="noopener noreferrer">See the job on {j.company}'s site</a></p></section>}
    <section><h2>{j.status === 'submitted' && !j.by_owner ? 'Answers that were sent' : 'Answers to send'}</h2>
      <dl className="answers">{Object.entries(j.approved_answers ?? j.all_answers).map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd><Copy text={a} label={q} /></div>)}</dl></section>
    {events.length > 0 && <section><h2>History</h2><ul className="log">{events.map(e => <li key={e.id} className={e.who === 'You' ? 'you' : ''}><b>{e.who}</b> {e.what[0].toLowerCase() + e.what.slice(1)}<time>{time(e.at)}</time></li>)}</ul></section>}
    {j.status === 'new' && <div className="acts">{mine('I already applied to this')}</div>}
  </article>
}

export function Ask({ q }: { q: Question }) {
  const [text, set] = useState(q.answer ?? '')
  return <form className="ask" onSubmit={e => { e.preventDefault(); reply(q.id, text).then(ok => ok && say('Saved.')) }}>
    <label><span>{q.question}</span>{q.hint && <small>{q.hint}</small>}<textarea rows={2} value={text} onChange={e => set(e.target.value)} /></label>
    <button className="btn small" disabled={text.trim() === (q.answer ?? '')}>Save</button></form>
}

function Track({ j }: { j: Job }) {
  const [stage, setStage] = useState(j.stage ?? 'Submitted'), [date, setDate] = useState(j.follow_up ?? ''), [note, setNote] = useState(j.note)
  return <form className="track" onSubmit={e => { e.preventDefault(); track(j.id, stage, note, date || null).then(ok => ok && say('Saved.')) }}>
    <fieldset><legend>Where is it now?</legend><div className="pills">{STAGES.map(s => <label key={s}><input type="radio" name="stage" checked={stage === s} onChange={() => setStage(s)} /><span>{s}</span></label>)}</div></fieldset>
    <label><span>Remind me to follow up on</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    <label><span>Notes</span><textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Interview date, contact person, next step" /></label>
    <button className="btn main">Save</button></form>
}
