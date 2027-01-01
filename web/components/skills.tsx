'use client'
import { GOAL, percent, wanted, type Desk, type Level, type Skill } from '@/lib/data'
import { know } from '@/lib/store'

const CHOICES: Record<Skill['kind'], [Level, string][]> = {
  skill: [['use', 'I can use it'], ['basics', 'I know the basics'], ['no', 'No']],
  cert: [['use', 'I have it'], ['no', 'No']],
}
export const Know = ({ skill: s, jobs }: { skill: Skill; jobs?: number }) => <li>
  <span><strong>{s.name}</strong>{jobs ? <small>{jobs} job{jobs > 1 ? 's' : ''}</small> : null}</span>
  <span className="seg" role="group" aria-label={s.name}>{CHOICES[s.kind].map(([level, text]) =>
    <button key={level} type="button" className={level === 'no' ? 'no' : ''} aria-pressed={s.level === level} onClick={() => know(s.name, s.level === level ? null : level)}>{text}</button>)}</span></li>

export function Skills({ desk }: { desk: Desk }) {
  const all = wanted(desk), open = desk.jobs.filter(j => ['new', 'approved', 'needs_you'].includes(j.status) && j.covered.length + j.missing.length > 0)
  const average = open.length ? Math.round(open.reduce((n, j) => n + percent(j), 0) / open.length) : 0, full = open.filter(j => percent(j) >= GOAL).length
  // An answered skill stays where it is, so the list doesn't jump under the finger.
  const part = (title: string, list: typeof all) => list.length > 0 && <section><h2>{title}</h2><ul className="know">{list.map(s => <Know key={s.name} skill={s} jobs={s.jobs} />)}</ul></section>
  const skills = all.filter(s => s.kind === 'skill')
  return <>
    <header className="head"><h1>Skills</h1><p>These are the keywords your jobs ask for that are not on your resume. Mark what you know, and it is added to every resume that needs it.</p></header>
    <section className="card wide"><h2>Average resume match: {average}%</h2><div className="bar" aria-hidden="true"><i style={{ width: `${average}%` }} /></div>
      <p className="soft">{full} of {open.length} resumes have reached {GOAL}%. Start at the top of the list, because those skills raise the most jobs. Employers ask about these in interviews, so mark only what you can explain.</p></section>
    {all.length === 0 && <p className="empty">No skills to check right now.</p>}
    {part('Asked by several jobs', skills.filter(s => s.jobs > 1))}
    {part('Certificates', all.filter(s => s.kind === 'cert'))}
    {part('Asked by one job', skills.filter(s => s.jobs === 1))}
  </>
}
