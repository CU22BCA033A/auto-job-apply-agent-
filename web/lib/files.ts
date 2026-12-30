'use client'
import { useEffect, useState } from 'react'
import type { Job } from './data'

export function download(href: string, name: string) {
  const a = document.createElement('a'); a.href = href; a.download = name
  document.body.append(a); a.click(); a.remove()
}

// Each PDF is made in this browser, once, from the same code that makes the one Claude sends.
const made = new Map<string, Promise<string>>()
export function resumeUrl(j: Job, base: unknown) {
  // After approval, always the version that was approved.
  const own = j.approved_resume ?? j.resume, shared = j.approved_base ?? base, id = JSON.stringify([own, shared])
  let url = made.get(id)
  if (!url) {
    url = import('./resume').then(async m => URL.createObjectURL(new Blob([(await m.resumePdf(shared, own)) as BlobPart], { type: 'application/pdf' })))
    url.catch(() => made.delete(id)); made.set(id, url)
  }
  return url
}
export const saveResume = async (j: Job, base: unknown) => download(await resumeUrl(j, base), `${j.file_name.replace(/[^\w.-]/g, '_')}.pdf`)

export function useResume(j: Job, base: unknown) {
  const [url, set] = useState<string>()
  useEffect(() => { let on = true; set(undefined); resumeUrl(j, base).then(u => on && set(u), () => {}); return () => { on = false } }, [j.id, j.approved_at, JSON.stringify(j.approved_resume ?? j.resume)]) // eslint-disable-line
  return url
}
