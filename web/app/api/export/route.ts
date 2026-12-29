import { getJobs, LABEL } from '@/lib/data'

// A leading =, +, - or @ would run as a formula in a spreadsheet.
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"` }

export async function GET() {
  const rows = (await getJobs()).map(j => [j.company, j.role, j.location, LABEL[j.status], j.stage, j.submitted_at?.slice(0, 10),
    j.status === 'submitted' ? (j.by_owner ? 'You' : 'Claude') : '', j.follow_up, j.covered.length, j.covered.length + j.missing.length, j.note, `${j.file_name}.pdf`, j.apply_url])
  const head = ['Company', 'Role', 'Location', 'Status', 'Stage', 'Submitted on', 'Submitted by', 'Follow up on', 'Keywords covered', 'Keywords in job', 'Notes', 'Resume', 'Link']
  return new Response('\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="Job applications.csv"' } })
}
