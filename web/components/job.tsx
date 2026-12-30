'use client'
import { useState } from 'react'
import { day, match, NEXT_STEP, posted, SENDING, STAGES, time, type Desk, type Job, type Question } from '@/lib/data'
import { carryOn, reopen, reply, say, sentMyself, skip, track } from '@/lib/store'
import { saveResume, useResume } from '@/lib/files'
import { Decide } from './actions'
import { A, Badge, Closing, Copy, Icon, Match, Status, Sure } from './ui'

export function JobView({ desk, job: j, next }: { desk: Desk; job: Job; next: () => void }) {
  const base = desk.profile!.resume, pdf = useResume(j, base), m = match(j)
  const asks = desk.questions.filter(q => q.job_id === j.id && !q.answer), general = desk.questions.filter(q => q.job_id === null && !q.answer).length
  const events = desk.activity.filter(e => e.job_id === j.id).slice(0, 30), own = j.approved_resume ?? j.resume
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
        ? `${j.company} only takes applications from your own account. One press saves your resume and opens their page, and your answers stay here to copy.`
        : !SENDING ? `Approving allows Claude to send this resume and these answers to ${j.company}. Claude is not connected to employer sites yet, so it waits until then, or you can submit it yourself.`
          : `Approving lets Claude send this resume and these answers to ${j.company}. If their site stops Claude, you get a link to finish it.`}</p>
      {j.earlier_yes && <p><b>You said yes on {day(j.earlier_yes)}</b>, before Claude could submit. Approve it again to go ahead.</p>}
      {general > 0 && <p>{general} of your <A href="/details">general questions</A> {general > 1 ? 'have' : 'has'} no answer yet.</p>}
      <Decide job={j} base={base} then={next} /></section>}

    {j.status === 'approved' && <section className="panel"><h2>Approved{j.approved_at && ` ${time(j.approved_at)}`}</h2>
      <p>{NEXT_STEP} {!SENDING && "If you don't want to wait, submit it yourself with the resume and answers here."}</p>
      <div className="acts">{!SENDING && there(j.apply_url)}{mine('I submitted it')}{back('Take back my approval')}</div></section>}
    {j.status === 'applying' && <section className="panel"><h2>Claude is applying now</h2><p>This page updates by itself when it is done.</p></section>}

    {j.status === 'needs_you' && <section className="panel turn"><h2>Your turn</h2>
      {j.needs_url ? <><ol className="steps"><li><button className="link" onClick={get}>Download your resume</button> for this job.</li><li>Open {j.company}'s page, sign in, and fill it in with the answers below.</li><li>Submit it there, then press "I submitted it" here.</li></ol>
        <div className="acts">{there(j.needs_url)}{mine('I submitted it')}{pass}</div></>
        : <><p>{j.needs}</p><p>{asks.length ? 'Answer below, then let Claude continue.' : 'Everything is answered. Claude can continue.'}</p>{asks.map(q => <Ask key={q.id} q={q} />)}
          <div className="acts">{asks.length === 0 && <button className="btn main" onClick={() => carryOn(j.id)}>Continue applying</button>}{pass}</div></>}</section>}

    {j.status === 'submitted' && <section className="panel"><h2>Submitted {j.submitted_at && day(j.submitted_at)}{j.by_owner ? ' by you' : ' by Claude'}</h2>
      {j.proof && <p><b>Their page said:</b> {j.proof}</p>}<Track j={j} />{j.by_owner && <div className="acts">{back('It was not submitted after all')}</div>}</section>}
    {j.status === 'skipped' && <section className="panel"><h2>You skipped this job</h2><div className="acts">{back('Bring it back')}</div></section>}
    {j.status === 'closed' && <section className="panel"><h2>The employer closed this job</h2></section>}
    {asks.length > 0 && !['skipped', 'needs_you'].includes(j.status) && <section className="panel"><h2>This form asks</h2>{asks.map(q => <Ask key={q.id} q={q} />)}</section>}

    <section className="sheet"><div><h2>Resume for this job</h2><p><b>{own.headline}</b></p><p className="soft">{own.summary}</p></div>
      <div className="acts"><a className="btn" href={pdf} target="_blank" aria-disabled={!pdf}>Read the PDF</a><button className="btn" onClick={get}>Download</button></div></section>

    {j.gap && <section><h2>Good to know</h2><p className="read">{j.gap}</p>{j.status_checked && <p className="read soft">{j.status_checked}</p>}
      <p><a href={j.apply_url} target="_blank" rel="noopener noreferrer">See the job on {j.company}'s site</a></p></section>}
    {m.all > 0 && <section><h2>Your resume covers {m.have} of {m.all} keywords</h2><ul className="chips">{j.covered.map(k => <li key={k}>{k}</li>)}</ul>
      {j.missing.length > 0 && <><h3>Not on your resume</h3><ul className="chips no">{j.missing.map(k => <li key={k}>{k}</li>)}</ul><p className="soft">These stay off because your details don't show them.</p></>}</section>}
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
