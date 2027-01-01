'use client'
import { useState } from 'react'
import { day, match, GOAL, newerResume, NEXT_STEP, ownerStep, percent, posted, SENDING, STAGES, time, toGoal, type Desk, type Job, type Question, type Skill } from '@/lib/data'
import { carryOn, know, newResume, reopen, reply, say, sentMyself, skip, track } from '@/lib/store'
import { saveResume, useResume } from '@/lib/files'
import { Decide } from './actions'
import { Paper } from './paper'
import { A, Badge, Closing, Copy, Icon, Status, Sure } from './ui'

const TABS = ['Overview', 'Resume', 'Answers', 'History'] as const

export function JobView({ desk, job: j, next }: { desk: Desk; job: Job; next: () => void }) {
  const [tab, show] = useState<(typeof TABS)[number]>('Overview')
  const base = desk.profile!.resume, pdf = useResume(j, base), m = match(j)
  const asks = desk.questions.filter(q => q.job_id === j.id && !q.answer), general = desk.questions.filter(q => q.job_id === null && !q.answer).length
  const events = desk.activity.filter(e => e.job_id === j.id).slice(0, 30), own = j.approved_resume ?? j.resume
  const get = () => { saveResume(j, base).catch(() => say('The resume could not be made. Try again.', { bad: true })) }
  const mine = (text: string) => <Sure sure="Yes, I submitted it" onSure={() => { sentMyself(j.id).then(ok => ok && say(`${j.company} is now under Applications.`)) }}>{text}</Sure>
  const back = (text: string) => <button className="btn" onClick={() => reopen(j.id)}>{text}</button>
  const pass = <button className="btn" onClick={() => { skip(j.id).then(ok => ok && say(`Skipped ${j.company}.`, { undo: () => reopen(j.id) })) }}>Skip</button>
  const there = (href: string) => <a className="btn main" href={href} target="_blank" rel="noopener noreferrer">Open their page</a>

  return <article className="job">
    <header><Badge name={j.company} big /><div><h1>{j.role}</h1><p>{j.company} · {j.location}</p>
      <p className="when">{posted(j)}<Closing job={j} /><Status job={j} /></p></div></header>
    <div className="jobcols"><div className="do">

    {j.status === 'new' && <section className="panel"><h2>Should Claude apply for you?</h2>
      <p>{j.needs_account
        ? `${ownerStep(j)} One press saves your resume and opens their page, and your answers stay here to copy.`
        : ownerStep(j) ? `${ownerStep(j)} After you approve, open their page from here and finish it with this resume and these answers.`
        : !SENDING ? `Approving allows Claude to send this resume and these answers to ${j.company}. Automatic sending is paused right now, so it waits until that is back, or you can submit it yourself.`
          : `Approving lets Claude send this resume and these answers to ${j.company}. If their site stops Claude, you get a link to finish it.`}</p>
      {j.earlier_yes && <p><b>You said yes on {day(j.earlier_yes)}</b>, before Claude could submit. Approve it again to go ahead.</p>}
      {general > 0 && <p>{general} of your <A href="/details">general questions</A> {general > 1 ? 'have' : 'has'} no answer yet.</p>}
      <Decide job={j} base={base} then={next} /></section>}

    {j.status === 'approved' && <section className="panel"><h2>Approved{j.approved_at && ` ${time(j.approved_at)}`}</h2>
      <p>{ownerStep(j) ? `${ownerStep(j)} Download the resume here, and submit it on their page with the texts under Answers.` : NEXT_STEP} {!SENDING && "If you don't want to wait, submit it yourself with the resume and answers here."}</p>
      <div className="acts">{(!SENDING || ownerStep(j)) && there(j.apply_url)}{mine('I submitted it')}{back('Take back my approval')}</div></section>}
    {j.status === 'applying' && <section className="panel"><h2>Claude is applying now</h2><p>This page updates by itself when it is done.</p></section>}

    {j.status === 'needs_you' && <section className="panel turn"><h2>Your turn</h2>
      {j.needs_url ? <>{ownerStep(j) && <p>{ownerStep(j)}</p>}<ol className="steps"><li><button className="link" onClick={get}>Download your resume</button> for this job.</li><li>Open {j.company}'s page, and fill it in with the texts under Answers.</li><li>Submit it there, then press "I submitted it" here.</li></ol>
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

    {j.status === 'new' && <div className="acts quiet">{mine('I already applied to this')}</div>}
    </div><div className="about">
      <div className="tabs line" role="group" aria-label="About this job">{TABS.map(t => <button key={t} type="button" aria-pressed={tab === t} onClick={() => show(t)}>{t}</button>)}</div>
      {tab === 'Overview' && <>
    {j.gap && <section><h2>Good to know</h2><p className="read">{j.gap}</p>{j.status_checked && <p className="read soft">{j.status_checked}</p>}
      <p><a href={j.apply_url} target="_blank" rel="noopener noreferrer">See the job on {j.company}'s site</a></p></section>}
    {m.all > 0 && <section><h2>Resume match: {percent(j)}%</h2><div className="bar" aria-hidden="true"><i style={{ width: `${percent(j)}%` }} /></div>
      <p>{m.have} of the {m.all} keywords in this job are on your resume. This is our own count, because employers don't publish their scores.</p>
      <Goal desk={desk} job={j} />
      <Keywords desk={desk} job={j} /></section>}

      </>}
      {tab === 'Resume' && <section><div className="acts"><a className="btn" href={pdf} target="_blank" aria-disabled={!pdf}>Read the PDF</a><button className="btn" onClick={get}>Download</button></div>
      <Paper base={j.approved_base ?? base} job={own} words={j.covered} /></section>}
      {tab === 'Answers' && <section><h2>{j.status === 'submitted' && !j.by_owner ? 'These answers were sent' : 'These answers go to the employer'}</h2>
      <dl className="answers">{Object.entries(j.approved_answers ?? j.all_answers).map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd><Copy text={a} label={q} /></div>)}</dl></section>}
      {tab === 'History' && <section>{events.length === 0 && <p className="soft">Nothing has happened yet.</p>}<ul className="log">{events.map(e => <li key={e.id} className={e.who === 'You' ? 'you' : ''}><b>{e.who}</b> {e.what[0].toLowerCase() + e.what.slice(1)}<time>{time(e.at)}</time></li>)}</ul></section>}
    </div></div>
  </article>
}

/** How far this resume is from the goal, and what holds it back. */
function Goal({ desk, job }: { desk: Desk; job: Job }) {
  const g = toGoal(job, desk.skills)
  return <p className="goal">{g.need === 0 ? <><b>This resume has reached {GOAL}%.</b> Nothing more is needed.</>
    : g.can ? <><b>{g.need} more skill{g.need > 1 ? 's' : ''} to reach {GOAL}%.</b> Click the ones you really know below, and this resume changes right away.</>
      : <><b>This job can reach {g.best}% at most.</b> It also asks for {g.stuck.join(', ')}, which you have not confirmed you have.</>}</p>
}

/** The keywords of a job. One click on a missing one says "I know this", and a second click takes it back. */
function Keywords({ desk, job: j }: { desk: Desk; job: Job }) {
  // A clicked word stays in its place until the page is opened again, so the list doesn't jump under the finger.
  const [first] = useState(j.missing), missing = [...new Set([...first, ...j.missing])], names = [...new Set(missing.flatMap(k => k.split(' / ')))]
  const can = names.flatMap(n => desk.skills.find(s => s.name === n) ?? []), known = new Set(can.map(s => s.name))
  const rest = missing.filter(k => !k.split(' / ').some(n => known.has(n)))
  const list = (kind: Skill['kind']) => can.filter(s => s.kind === kind).map(s => {
    const on = s.level === 'use' || s.level === 'basics'
    return <li key={s.name}><button type="button" aria-pressed={on} onClick={() => know(s.name, on ? null : 'use')}><Icon name={on ? 'check' : 'plus'} />{s.name}</button></li>
  })
  const skills = list('skill'), certs = list('cert')
  return <><ul className="chips">{j.covered.filter(k => !known.has(k)).map(k => <li key={k}>{k}</li>)}</ul>
    {skills.length > 0 && <><h3>Do you know any of these?</h3><p className="soft">Click each one you know, and it goes on every resume that needs it. Click again to take it off. Employers ask about these in interviews, so choose what you can explain. If you know only the basics, say so on the <A href="/skills">Skills page</A>.</p>
      <ul className="chips pick">{skills}</ul></>}
    {certs.length > 0 && <><h3>Do you have any of these certificates?</h3><p className="soft">Click only the ones you have already passed.</p><ul className="chips pick">{certs}</ul></>}
    {rest.length > 0 && <><h3>Also asked for</h3><ul className="chips no">{rest.map(k => <li key={k}>{k}</li>)}</ul></>}</>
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
