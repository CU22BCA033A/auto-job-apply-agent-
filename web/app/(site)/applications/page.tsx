import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge } from '@/components/client'
import { day, daysTo, getJobs, STAGES } from '@/lib/data'

export const metadata: Metadata = { title: 'Applications' }

export default async function Applications() {
  const jobs = (await getJobs()).filter(j => j.status === 'submitted').sort((a, b) => (b.submitted_at ?? '').localeCompare(a.submitted_at ?? ''))
  const heard = jobs.filter(j => !['Submitted', 'No reply'].includes(j.stage ?? 'Submitted')).length
  return <>
    <header className="head"><h1>Applications</h1><p>{jobs.length ? `${jobs.length} submitted, ${heard} with a reply.` : 'Every submitted application is tracked here, with its resume, answers and stage.'}</p>
      <a className="btn" href="/api/export">Download as spreadsheet</a></header>
    {jobs.length ? STAGES.map(s => { const list = jobs.filter(j => (j.stage ?? 'Submitted') === s); return list.length > 0 && (
      <section key={s}><h2>{s} <span className="soft">{list.length}</span></h2><ul className="rows">{list.map(j => (
        <li key={j.id}><Link className="row" href={`/jobs/${j.id}`}><Badge name={j.company} />
          <span className="what"><strong>{j.role}</strong><span>{j.company}, submitted {j.submitted_at && day(j.submitted_at)}</span>{j.note && <span className="clip">{j.note}</span>}</span>
          <span className="tags">{j.follow_up && !['Offer', 'Rejected'].includes(s) && <em className={`tag ${daysTo(j.follow_up) <= 0 ? 'due' : ''}`}>{daysTo(j.follow_up) <= 0 ? 'Follow up now' : `Follow up ${day(j.follow_up)}`}</em>}</span></Link></li>))}</ul></section>) })
      : <p className="empty">Nothing submitted yet. <Link href="/jobs">Approve a job</Link> and it moves here once it is sent.</p>}
  </>
}
