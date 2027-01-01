'use client'
import { usePathname } from 'next/navigation'
import { useState, type AnchorHTMLAttributes, type ReactNode } from 'react'
import { deadline, LABEL, match, posted, TONE, type Job } from '@/lib/data'

/** Changes the page without asking a server for it. */
export function go(href: string) { history.pushState(null, '', href); scrollTo(0, 0) }
export function A({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const here = usePathname()
  return <a href={href} aria-current={here === href ? 'page' : undefined} {...rest} onClick={e => {
    onClick?.(e)
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault(); if (here !== href) go(href)
  }} />
}

/** A button that asks once more before it acts. */
export function Sure({ children, sure, onSure, look = '' }: { children: ReactNode; sure: string; onSure: () => void; look?: string }) {
  const [asked, ask] = useState(false)
  return <button type="button" className={`btn ${asked ? 'main' : look}`} onBlur={() => ask(false)} onClick={() => { if (asked) { ask(false); onSure() } else ask(true) }}>{asked ? sure : children}</button>
}

export function Badge({ name, big }: { name: string; big?: boolean }) {
  const hue = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 6
  return <span className={`badge h${hue}${big ? ' big' : ''}`} aria-hidden="true">{name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
}

export function Match({ job, big }: { job: Job; big?: boolean }) {
  const m = match(job); if (!m.all) return null
  return <span className={`match${big ? ' big' : ''}`} title={`${m.have} of ${m.all} job keywords are on your resume`}>
    <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${100 * m.part} 100`} transform="rotate(-90 18 18)" /></svg>
    <b aria-hidden="true">{big ? <>{m.have}<small>/{m.all}</small></> : `${Math.round(100 * m.part)}%`}</b><span className="sr">{m.have} of {m.all} keywords on your resume</span></span>
}

export const Status = ({ job }: { job: Job }) => <em className={`tag ${TONE[job.status]}`}>{job.status === 'submitted' ? job.stage ?? 'Submitted' : LABEL[job.status]}</em>
export const Closing = ({ job }: { job: Job }) => deadline(job) && ['new', 'approved', 'needs_you'].includes(job.status) ? <em className="tag due">{deadline(job)}</em> : null

export function JobRow({ job, wide, status = true }: { job: Job; wide?: boolean; status?: boolean }) {
  const state = <><Closing job={job} />{status && job.status !== 'new' && <Status job={job} />}</>
  if (wide) return <A href={`/jobs/${job.id}`} className="row"><Badge name={job.company} />
    <span className="what"><strong>{job.role}</strong><span>{job.company}</span></span>
    <span className="where">{job.location}</span><span className="when">{posted(job)}{state}</span><Match job={job} /></A>
  return <A href={`/jobs/${job.id}`} className="row">
    <Badge name={job.company} />
    <span className="what"><strong>{job.role}</strong><span>{job.company} · {job.location}</span>
      <span className="when">{posted(job)}{state}</span></span>
    <Match job={job} /></A>
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [said, say] = useState('Copy')
  return <button type="button" className="btn small" aria-label={`Copy: ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(text); say('Copied') } catch { say('Select it') }
    setTimeout(() => say('Copy'), 1800)
  }}>{said}</button>
}

const PATHS = {
  today: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z',
  jobs: 'M4 8.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM9 8V5.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V8M4 13h16',
  sent: 'M20 4 10.5 13.5M20 4l-6 16-3.5-6.5L4 10z',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.4 3.8-5 7.5-5s6.7 1.600 7.5 5',
  skills: 'M12 4l2.400 5 5.600.700-4.100 3.800 1.100 5.500-5-2.700-5 2.700 1.100-5.500L4 9.700 9.600 9z',
  plus: 'M12 5.500v13M5.500 12h13',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  back: 'M14.500 5.500 8 12l6.500 6.500',
  next: 'M9.500 5.500 16 12l-6.500 6.500',
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
/** Three resumes, the front one approved. */
export const Art = () => <svg className="art" viewBox="0 0 520 250" aria-hidden="true">{([['#3d55f5', 15, 352, 30], ['#8797ff', 3, 262, 34], ['#fff', -9, 172, 62]] as [string, number, number, number][]).map(([c, r, x, y]) => <g key={c} transform={`translate(${x} ${y}) rotate(${r})`}>
  <rect x="9" y="12" width="170" height="240" rx="12" fill="#0b1142" opacity=".28" /><rect width="170" height="240" rx="12" fill={c} />
  <g fill={c === '#fff' ? '#c9d1ff' : '#ffffff40'}><rect x="20" y="58" width="130" height="7" rx="3.5" /><rect x="20" y="74" width="112" height="7" rx="3.5" /><rect x="20" y="104" width="130" height="7" rx="3.5" /><rect x="20" y="120" width="92" height="7" rx="3.5" /><rect x="20" y="150" width="124" height="7" rx="3.500" /></g>
  <rect x="20" y="24" width="84" height="14" rx="5" fill={c === '#fff' ? '#1f37dc' : '#ffffff66'} /></g>)}
  <circle cx="338" cy="92" r="33" fill="#0b1142" opacity=".28" /><circle cx="334" cy="86" r="33" fill="#ffb52b" /><path d="M319 87l10.500 10.500L350 75" fill="none" stroke="#0b1142" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /></svg>
export const Logo = () => <svg className="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" /><path d="M9 16.500l5 5 9-11" /></svg>
