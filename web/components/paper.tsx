'use client'
import { useMemo, type ReactNode } from 'react'
import { resumeParts } from '@/lib/resume'

type Line = { k?: string; label?: string; text: string }
type Parts = { name: string; contact: string[]; headline: string; summary: string; skills: Line[]; certifications: string[]
  experience: { title: string; dates: string; bullets: Line[]; label?: string; text?: string }[]; projects: { title: string; text: string }[]; education: { title: string; dates: string; place: string }[] }

/** The resume as a page, with the job's keywords marked. The PDF is made from the same data. */
export function Paper({ base, job, words }: { base: unknown; job: unknown; words: string[] }) {
  const r = useMemo(() => resumeParts(base as never, job as never) as unknown as Parts, [base, job])
  const find = useMemo(() => words.length ? new RegExp(`(?<![\\w])(${[...words].sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w])`, 'gi') : null, [words])
  const mark = (t: string): ReactNode => find ? t.split(find).map((x, i) => (i % 2 ? <mark key={i}>{x}</mark> : x)) : t
  return <div className="paper"><header><p className="name">{r.name}</p><p><b>{mark(r.headline)}</b></p>{r.contact.map(c => <p key={c}>{c}</p>)}</header>
    <h3>PROFESSIONAL SUMMARY</h3><p>{mark(r.summary)}</p>
    <h3>TECHNICAL SKILLS</h3>{r.skills.map(s => <p key={s.label}><b>{s.label}:</b> {mark(s.text)}</p>)}
    <h3>EXPERIENCE</h3>{r.experience.map(e => e.label ? e.text && <p key={e.label}><b>{e.label}:</b> {mark(e.text)}</p> : <div key={e.title}><h4>{e.title}<span>{e.dates}</span></h4><ul>{e.bullets.map((b, i) => <li key={i}>{mark(b.text)}</li>)}</ul></div>)}
    <h3>PROJECTS</h3>{r.projects.map(p => <div key={p.title}><h4>{p.title}</h4><ul><li>{mark(p.text)}</li></ul></div>)}
    <h3>CERTIFICATIONS</h3>{r.certifications.map(c => <p key={c}>{mark(c)}</p>)}
    <h3>EDUCATION</h3>{r.education.map(e => <div key={e.title}><h4>{mark(e.title)}<span>{e.dates}</span></h4><p>{e.place}</p></div>)}</div>
}
