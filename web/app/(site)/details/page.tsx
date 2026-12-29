import type { Metadata } from 'next'
import { answer } from '../../actions'
import { Form } from '@/components/client'
import { getProfile, getQuestions } from '@/lib/data'

export const metadata: Metadata = { title: 'My details' }

export default async function Details() {
  const [profile, all] = await Promise.all([getProfile(), getQuestions()])
  const list = all.filter(q => q.job_id === null), open = list.filter(q => !q.answer), done = list.filter(q => q.answer)
  return <>
    <header className="head"><h1>My details</h1><p>Claude fills forms from this page only. Leave a question empty and Claude asks you before using it.</p></header>
    {open.length > 0 && <section><h2>Please answer</h2><div className="qs">{open.map(q => <Q key={q.id} q={q} />)}</div></section>}
    <section><h2>Saved answers</h2><p className="soft">Changes are used for jobs you approve from now on.</p><div className="qs">{done.map(q => <Q key={q.id} q={q} />)}</div></section>
    <section><h2>Contact details</h2><dl className="facts">{Object.entries(profile.details).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="soft">To change these, tell Claude in your project chat, because they are also on every resume.</p></section>
  </>
}

function Q({ q }: { q: { id: number; question: string; hint: string; answer: string | null } }) {
  return <Form action={answer} hidden={{ id: q.id }} button="Save" className="ask">
    <label><span>{q.question}</span>{q.hint && <small>{q.hint}</small>}<textarea name="answer" rows={2} defaultValue={q.answer ?? ''} /></label></Form>
}
