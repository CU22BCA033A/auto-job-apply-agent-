'use client'
import { useEffect, useMemo, useState } from 'react'
import { inPlace, isFresh, daysTo, PLACES, SORTS, sorter, type Desk, type Job, type Place, type Sort } from '@/lib/data'
import { JobView } from './job'
import { go, JobRow } from './ui'

const GROUPS: [string, string, (j: Job) => boolean][] = [
  ['new', 'To decide', j => j.status === 'new'], ['claude', 'With Claude', j => j.status === 'approved' || j.status === 'applying'],
  ['needs_you', 'Needs you', j => j.status === 'needs_you'], ['submitted', 'Submitted', j => j.status === 'submitted'],
  ['skipped', 'Skipped', j => j.status === 'skipped'], ['closed', 'Closed', j => j.status === 'closed'], ['all', 'All', () => true]]
const DAYS = { 0: 'Any time', 3: 'Last 3 days', 7: 'Last 7 days', 14: 'Last 14 days', 30: 'Last 30 days' }
type View = { group: string; sort: Sort; place: Place; days: number; find: string }
const FIRST: View = { group: 'new', sort: 'newest', place: 'any', days: 0, find: '' }
const KEEP = 'job-desk-view'
let kept: View | undefined
export const recall = (): View => {
  if (!kept) { let v = {}; try { v = JSON.parse(localStorage.getItem(KEEP) ?? '{}') } catch {} ; kept = { ...FIRST, ...v }
    if (!(kept.sort in SORTS)) kept.sort = 'newest'; if (!(kept.place in PLACES)) kept.place = 'any'; if (!(kept.days in DAYS)) kept.days = 0 }
  return kept
}

/** Remembers a choice for every page that lists jobs. */
export const keep = (v: View) => { kept = v; const { sort, place, days } = v; try { localStorage.setItem(KEEP, JSON.stringify({ sort, place, days })) } catch {} }

export function Jobs({ desk, id }: { desk: Desk; id?: number }) {
  const [view, setView] = useState(recall)
  const change = (v: Partial<View>) => { const next = { ...view, ...v }; setView(next); keep(next) }
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('show')
  useEffect(() => { if (asked && GROUPS.some(g => g[0] === asked)) { change({ group: asked }); history.replaceState(null, '', '/jobs') } }, [asked]) // eslint-disable-line

  const near = useMemo(() => {
    const words = view.find.toLowerCase().split(/\s+/).filter(Boolean)
    return desk.jobs.filter(j => inPlace(j, view.place) && (!view.days || (j.posted !== null && -daysTo(j.posted) <= view.days)) &&
      words.every(w => `${j.company} ${j.role} ${j.location}`.toLowerCase().includes(w))).sort(sorter(view.sort))
  }, [desk.jobs, view])
  const shown = near.filter(GROUPS.find(g => g[0] === view.group)![2])
  // With room for two panes, the first job is already open.
  const open = desk.jobs.find(j => j.id === (id ?? shown[0]?.id))
  const next = () => { const at = shown.findIndex(j => j.id === open?.id), to = shown[at + 1] ?? shown[at - 1]; go(to && to.id !== open?.id ? `/jobs/${to.id}` : '/jobs') }
  const filtered = view.place !== 'any' || view.days > 0 || view.find !== '', blank = desk.jobs.filter(j => !j.posted).length

  return <div className={`split${id ? ' open' : ''}`}>
    <div className="list">
      <header><h1>Jobs</h1></header>
      <div className="tabs" role="group" aria-label="Show">{GROUPS.map(([key, name, f]) => { const n = near.filter(f).length
        return (n > 0 || key === 'new' || key === 'all' || key === view.group) && <button key={key} type="button" aria-pressed={view.group === key} onClick={() => { change({ group: key }); if (id) go('/jobs') }}>{name} <b>{n}</b></button> })}</div>
      <div className="tools">
        <label className="wide"><span className="sr">Find a job</span><input type="search" value={view.find} onChange={e => change({ find: e.target.value })} placeholder="Find a company, role or city" /></label>
        <label className="wide"><span>Sort by</span><select value={view.sort} onChange={e => change({ sort: e.target.value as Sort })}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span>Posted</span><select value={view.days} onChange={e => change({ days: Number(e.target.value) })}>{Object.entries(DAYS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span>Place</span><select value={view.place} onChange={e => change({ place: e.target.value as Place })}>{Object.entries(PLACES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      {view.days > 0 && blank > 0 && <p className="soft note">{blank} jobs without a posting date are hidden.</p>}
      {shown.length ? <ul className="rows">{shown.map(j => <li key={j.id}>{isFresh(j) && <em className="dot" title="Added in the last day"><span className="sr">New</span></em>}<JobRow job={j} active={j.id === open?.id} status={view.group === 'all' || view.group === 'submitted'} /></li>)}</ul>
        : <div className="empty"><p>{filtered ? 'No job fits these filters.' : 'Nothing here right now.'}</p>{filtered && <button className="btn" onClick={() => change({ place: 'any', days: 0, find: '' })}>Clear filters</button>}</div>}
    </div>
    <div className="pane">{open ? <JobView key={open.id} desk={desk} job={open} next={next} />
      : <p className="empty">{id ? "This job isn't here. It may have been removed." : 'Pick a job to see its resume and answers.'}</p>}</div>
  </div>
}
