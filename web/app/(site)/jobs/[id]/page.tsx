import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { answer, moveJob, trackJob } from '../../../actions'
import { Badge, Copy, Form } from '@/components/client'
import { day, deadline, getActivity, getJobs, getQuestions, LABEL, match, NEXT_STEP, SENDING, STAGES, time } from '@/lib/data'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ after?: string }> }
const load = async (p: Props['params']) => { const id = Number((await p).id); return (await getJobs()).find(j => j.id === id) }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const j = await load(params); return { title: j ? `${j.company}, ${j.role}` : 'Job not found' }
}

export default async function JobPage({ params, searchParams }: Props) {
  const id = Number((await params).id); if (!Number.isInteger(id)) notFound()
  const [j, events, all, { after }] = await Promise.all([load(params), getActivity(30, id), getQuestions(), searchParams])
  if (!j) notFound()
  const asks = all.filter(q => q.job_id === j.id && !q.answer), general = all.filter(q => q.job_id === null && !q.answer)
  const m = match(j), resume = `/api/resume/${j.id}`, answers = Object.entries(j.approved_answers ?? j.all_answers)
  const move = (to: string, button: string, look = '', confirm?: string, take?: { page: string; file: string }) =>
    <Form action={moveJob} hidden={{ job: j.id, to }} button={button} look={look} confirm={confirm} take={take} />

  return (
    <>
      {after && <p className="flash" role="status">{after === 'yours' ? "Approved. Your resume is downloading and the employer's page is open in a new tab." : after === 'approve' ? `Approved. ${NEXT_STEP} Here is the next job.` : 'Skipped. Here is the next job.'}</p>}
      <p className="back"><Link href="/jobs">All jobs</Link></p>
      <header className="job"><Badge name={j.company} /><div><h1>{j.role}</h1><p>{j.company}, {j.location}</p>
        <p className="tags"><em className={`tag ${j.status === 'submitted' ? 'done' : j.status === 'needs_you' ? 'due' : 'wait'}`}>{LABEL[j.status]}</em>
          {deadline(j) && j.status !== 'submitted' && <em className="tag due">{deadline(j)}</em>}</p></div></header>

      {j.status === 'new' && <section className="decide"><h2>Should Claude apply for you?</h2>
        <p>{j.needs_account
          ? `${j.company} only takes applications from a signed-in account. One press saves your resume and opens its page. Your answers stay here, ready to copy.`
          : !SENDING ? `Approving allows Claude to send the resume and answers on this page to ${j.company}. Claude is not connected to employer sites yet, so it waits until then, or you can submit it yourself.`
          : `Approving lets Claude send the resume and answers on this page to ${j.company}. If the site stops Claude with a sign-in or a CAPTCHA, you get a link to finish it.`}</p>
        {j.earlier_yes && <p><b>You said yes on {day(j.earlier_yes)}</b>, when Claude could not submit yet. Approve it again to go ahead.</p>}
        {general.length > 0 && <p>{general.length} of your <Link href="/details">general questions</Link> {general.length > 1 ? 'have' : 'has'} no answer yet. Claude asks you if this form needs {general.length > 1 ? 'them' : 'it'}.</p>}
        <div className="acts">{move('approve', j.needs_account ? 'Approve, take me there' : 'Approve, apply for me', 'main big', undefined, j.needs_account ? { page: j.apply_url, file: `${resume}?save=1` } : undefined)}{move('skip', 'Skip')}</div></section>}

      {j.status === 'approved' && <section className="decide"><h2>Approved{j.approved_at && ` ${time(j.approved_at).replace('Today', 'today')}`}</h2>
        <p>{NEXT_STEP} {SENDING ? "You don't need to keep anything open." : "If you don't want to wait, submit it yourself with the resume and answers here, then press \"I submitted it myself\"."}</p>
        <div className="acts">{!SENDING && <><a className="btn main" href={j.apply_url} target="_blank" rel="noopener noreferrer">Take me there</a><a className="btn" href={`${resume}?save=1`}>Download resume</a></>}{move('reopen', 'Take back my approval')}{move('myself', 'I submitted it myself', '', 'Yes, it is submitted')}</div></section>}
      {j.status === 'applying' && <section className="decide"><h2>Claude is applying now</h2><p>This page updates by itself when it is done.</p></section>}

      {j.status === 'needs_you' && <section className="turn"><h2>Your turn</h2><p>{j.needs}</p>
        {j.needs_url ? <>
          <ol className="steps"><li>Download your resume for this job.</li><li>Open the employer's page, sign in or solve what it asks, and fill it in with the answers below.</li><li>Submit it there, then press "I submitted it" so it is tracked.</li></ol>
          <div className="acts"><a className="btn main big" href={j.needs_url} target="_blank" rel="noopener noreferrer">Take me there</a>
            <a className="btn" href={`${resume}?save=1`}>Download resume</a>{move('myself', 'I submitted it', '', 'Yes, it is submitted')}{move('skip', 'Skip')}</div></>
          : <><p>{asks.length ? 'Answer below, then let Claude continue.' : 'Everything is answered. Claude can continue.'}</p>
            {asks.map(q => <Ask key={q.id} q={q} />)}
            <div className="acts">{asks.length === 0 && move('continue', 'Continue applying', 'main big')}{move('skip', 'Skip')}</div></>}</section>}

      {asks.length > 0 && j.status !== 'skipped' && (j.status !== 'needs_you' || j.needs_url) && <section><h2>This form asks</h2>{asks.map(q => <Ask key={q.id} q={q} />)}</section>}

      {j.status === 'submitted' && <section className="decide"><h2>Submitted {j.submitted_at && day(j.submitted_at)}{j.by_owner ? ' by you' : ' by Claude'}</h2>
        {j.proof && <p><b>The employer's page said:</b> {j.proof}</p>}
        <Form action={trackJob} hidden={{ job: j.id }} button="Save" look="main" className="track">
          <fieldset><legend>Where is it now?</legend><div className="pills">{STAGES.map(s => (
            <label key={s}><input type="radio" name="stage" value={s} defaultChecked={(j.stage ?? 'Submitted') === s} /><span>{s}</span></label>))}</div></fieldset>
          <label><span>Remind me to follow up on</span><input type="date" name="follow_up" defaultValue={j.follow_up ?? ''} /></label>
          <label><span>Notes</span><textarea name="note" defaultValue={j.note} placeholder="Interview date, contact person, next step" /></label></Form>
        {j.by_owner && move('reopen', 'It was not submitted after all')}</section>}
      {j.status === 'skipped' && <section className="decide"><p>You skipped this job.</p>{move('reopen', 'Bring it back')}</section>}
      {j.status === 'closed' && <section className="decide"><p>The employer closed this job{j.status_checked ? `. ${j.status_checked}` : '.'}</p></section>}

      <div className="cols">
        <div>
          {j.gap && <section><h2>Good to know</h2><p className="read">{j.gap}</p>{j.status_checked && <p className="read soft">{j.status_checked}</p>}</section>}
          {m.all > 0 && <section><h2>Your resume covers {m.have} of {m.all} keywords</h2><p className="bigmeter"><i style={{ width: `${100 * m.part}%` }} /></p>
            <ul className="chips">{j.covered.map(k => <li key={k}>{k}</li>)}</ul>
            {j.missing.length > 0 && <><h3>Not on your resume</h3><ul className="chips no">{j.missing.map(k => <li key={k}>{k}</li>)}</ul>
              <p className="soft">These stay off because your details don't show them. Employers' systems score differently, so this is a guide.</p></>}</section>}
          <section><h2>{j.status === 'submitted' && !j.by_owner ? 'Answers that were sent' : 'Answers to send'}</h2>
            <dl className="answers">{answers.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd><Copy text={a} label={q} /></div>)}</dl></section>
        </div>
        <div>
          <section className="card"><h2>Resume for this job</h2><p>{j.resume.headline}</p><p className="soft">{j.resume.summary}</p>
            <div className="acts"><a className="btn" href={resume} target="_blank">Read the PDF</a><a className="btn" href={`${resume}?save=1`}>Download</a></div></section>
          <section className="card"><h2>The job</h2><p><a href={j.apply_url} target="_blank" rel="noopener noreferrer">Open the employer's page</a></p>
            {j.status === 'new' && move('myself', 'I already applied to this', '', 'Yes, I applied')}</section>
          {events.length > 0 && <section><h2>History</h2><ul className="log">{events.map(e => <li key={e.id}><b>{e.who}</b> {e.what[0].toLowerCase() + e.what.slice(1)}<time>{time(e.at)}</time></li>)}</ul></section>}
        </div>
      </div>
    </>
  )
}

function Ask({ q }: { q: { id: number; question: string; hint: string } }) {
  return <Form action={answer} hidden={{ id: q.id }} button="Save answer" className="ask"><label><span>{q.question}</span>{q.hint && <small>{q.hint}</small>}<textarea name="answer" required rows={2} /></label></Form>
}
