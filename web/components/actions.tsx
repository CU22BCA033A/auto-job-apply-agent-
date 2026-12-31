'use client'
import { NEXT_STEP, ownerStep, type Job } from '@/lib/data'
import { approve, reopen, say, skip } from '@/lib/store'
import { saveResume } from '@/lib/files'

/** Approve and skip. The screen changes at once, and the choice is saved behind it. */
export function Decide({ job, base, then }: { job: Job; base: unknown; then?: () => void }) {
  const yes = () => {
    if (job.needs_account) { window.open(job.apply_url, '_blank', 'noopener,noreferrer'); saveResume(job, base).catch(() => {}) }
    approve(job.id).then(ok => ok && (job.needs_account
      ? say(`Approved. Your resume is downloading, and ${job.company}'s page is open in a new tab.`)
      : say(`Approved ${job.company}. ${ownerStep(job) || NEXT_STEP}`, { undo: () => reopen(job.id) })))
    if (!job.needs_account) then?.()
  }
  const no = () => { skip(job.id).then(ok => ok && say(`Skipped ${job.company}.`, { undo: () => reopen(job.id) })); then?.() }
  return <div className="acts"><button className="btn main big" onClick={yes}>{job.needs_account ? 'Approve and open their page' : ownerStep(job) ? 'Approve' : 'Approve, apply for me'}</button>
    <button className="btn big" onClick={no}>Skip</button></div>
}
