'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useActionState, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Result } from '@/app/actions'

type Action = (state: Result, form: FormData) => Promise<Result>

/** A form that shows when it is busy, and what happened. */
export function Form({ action, children, button, busy = 'Saving', look = '', hidden = {}, confirm, className = '', take }: {
  action: Action; children?: ReactNode; button: ReactNode; busy?: string; look?: string
  hidden?: Record<string, string | number>; confirm?: string; className?: string
  take?: { page: string; file: string }
}) {
  const [state, run, pending] = useActionState(action, null)
  const [sure, setSure] = useState(false)
  // One press: save the resume and open the employer's page, while the approval is recorded.
  const go = take && (() => {
    const a = document.createElement('a'); a.href = take.file; a.download = ''; a.click()
    window.open(take.page, '_blank', 'noopener,noreferrer')
  })
  return (
    <form action={run} className={className}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {confirm && !sure
        ? <button type="button" className={`btn ${look}`} onClick={() => setSure(true)}>{button}</button>
        : <button key="go" className={`btn ${look}`} disabled={pending} onClick={go}>{pending ? busy : confirm ?? button}</button>}
      {state?.error && <p className="bad" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="good" role="status">{state.ok}</p>}
    </form>
  )
}

export function Nav({ links }: { links: { href: string; name: string; count?: number }[] }) {
  const path = usePathname()
  return (
    <nav aria-label="Main">
      {links.map(l => {
        const here = l.href === '/' ? path === '/' : path.startsWith(l.href)
        return <Link key={l.href} href={l.href} aria-current={here ? 'page' : undefined}>{l.name}{l.count ? <b>{l.count}</b> : null}</Link>
      })}
    </nav>
  )
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [said, say] = useState('Copy')
  return (
    <button type="button" className="btn small" aria-label={`Copy: ${label}`} onClick={async () => {
      try { await navigator.clipboard.writeText(text); say('Copied') } catch { say('Select it instead') }
      setTimeout(() => say('Copy'), 1800)
    }}>{said}</button>
  )
}

/** Shows Claude's progress without a reload: refreshes each minute and when you come back to the tab. */
export function Live() {
  const router = useRouter()
  useEffect(() => {
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
    const go = () => { if (document.visibilityState === 'visible' && !typing()) router.refresh() }
    const t = setInterval(go, 60_000)
    document.addEventListener('visibilitychange', go)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', go) }
  }, [router])
  return null
}

export type Row = {
  id: number; company: string; role: string; location: string; group: string; label: string; tone: string
  due: string; fresh: boolean; have: number; all: number; found: string
}

export function JobList({ rows, groups, start }: { rows: Row[]; groups: { key: string; name: string }[]; start: string }) {
  const [group, setGroup] = useState(start), [find, setFind] = useState(''), [sort, setSort] = useState('urgent')
  const shown = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean)
    const list = rows.filter(r => (group === 'all' || r.group === group) &&
      words.every(w => `${r.company} ${r.role} ${r.location}`.toLowerCase().includes(w)))
    if (sort === 'match') list.sort((a, b) => b.have / (b.all || 1) - a.have / (a.all || 1))
    if (sort === 'newest') list.sort((a, b) => b.found.localeCompare(a.found) || b.id - a.id)
    return list
  }, [rows, group, find, sort])
  return (
    <>
      <div className="tabs" role="group" aria-label="Show">
        {groups.map(g => {
          const n = g.key === 'all' ? rows.length : rows.filter(r => r.group === g.key).length
          return <button key={g.key} type="button" aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>{g.name} <b>{n}</b></button>
        })}
      </div>
      <div className="tools">
        <label className="grow"><span>Find a job</span><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Company, role or city" /></label>
        <label><span>Sort by</span><select value={sort} onChange={e => setSort(e.target.value)}>
          <option value="urgent">Most urgent</option><option value="match">Best match</option><option value="newest">Newest</option>
        </select></label>
      </div>
      {shown.length ? <ul className="rows">{shown.map(r => (
        <li key={r.id}><Link href={`/jobs/${r.id}`} className="row">
          <Badge name={r.company} />
          <span className="what"><strong>{r.role}</strong><span>{r.company}, {r.location}</span></span>
          <span className="tags">{r.fresh && <em className="tag new">New today</em>}{r.due && <em className="tag due">{r.due}</em>}
            <em className={`tag ${r.tone}`}>{r.label}</em></span>
          {r.all > 0 && <span className="meter" title="Job keywords on your resume"><i style={{ width: `${100 * r.have / r.all}%` }} /><span>{r.have} of {r.all} keywords</span></span>}
        </Link></li>))}</ul>
        : <p className="empty">{find ? `No job here matches "${find}".` : 'Nothing here right now.'}</p>}
    </>
  )
}

export function Badge({ name }: { name: string }) {
  return <span className="badge" aria-hidden="true">{name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
}
