import { signedIn } from '@/lib/supabase'
import { resumePdf } from '@/lib/resume'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id), db = await signedIn()
  if (!Number.isInteger(id)) return new Response('Not found', { status: 404 })
  const [job, profile, approval] = await Promise.all([
    db.from('jobs').select('resume,file_name').eq('id', id).maybeSingle(),
    db.from('profile').select('resume').maybeSingle(),
    db.from('approvals').select('resume').eq('job_id', id).maybeSingle()])
  if (!job.data || !profile.data) return new Response('Not found', { status: 404 })
  // After approval, always the version that was approved.
  const { base, job: own } = approval.data?.resume ?? { base: profile.data.resume, job: job.data.resume }
  const save = new URL(request.url).searchParams.has('save') ? 'attachment' : 'inline'
  return new Response(Buffer.from(await resumePdf(base, own)), { headers: {
    'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `${save}; filename="${job.data.file_name.replace(/[^\w.-]/g, '_')}.pdf"` } })
}
