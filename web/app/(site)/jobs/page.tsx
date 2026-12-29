import type { Metadata } from 'next'
import { JobList, type Row } from '@/components/client'
import { deadline, getJobs, isFresh, LABEL, match, urgent, type Status } from '@/lib/data'

export const metadata: Metadata = { title: 'Jobs' }
const GROUPS = [{ key: 'new', name: 'To decide' }, { key: 'claude', name: 'With Claude' }, { key: 'needs_you', name: 'Needs you' },
  { key: 'submitted', name: 'Submitted' }, { key: 'skipped', name: 'Skipped' }, { key: 'closed', name: 'Closed' }, { key: 'all', name: 'All' }]
const group = (s: Status) => s === 'approved' || s === 'applying' ? 'claude' : s
const TONE: Partial<Record<Status, string>> = { approved: 'wait', applying: 'wait', needs_you: 'due', submitted: 'done' }

export default async function Jobs({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams
  const rows: Row[] = (await getJobs()).sort(urgent).map(j => ({
    id: j.id, company: j.company, role: j.role, location: j.location, group: group(j.status),
    label: j.status === 'submitted' ? j.stage ?? 'Submitted' : LABEL[j.status], tone: TONE[j.status] ?? '',
    due: ['new', 'approved', 'needs_you'].includes(j.status) ? deadline(j) : '', fresh: isFresh(j), have: match(j).have, all: match(j).all, found: j.found_at,
  }))
  const start = GROUPS.some(g => g.key === show) ? show! : 'new'
  return <><header className="head"><h1>Jobs</h1><p>Every opening found for you. Open one to see the resume and answers, then approve or skip.</p></header>
    <JobList key={start} rows={rows} groups={GROUPS} start={start} /></>
}
