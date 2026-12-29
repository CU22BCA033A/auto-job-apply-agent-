import Link from 'next/link'
import { signOut } from '../actions'
import { Live, Nav } from '@/components/client'
import { getJobs, getProfile, getQuestions } from '@/lib/data'

export default async function Site({ children }: { children: React.ReactNode }) {
  const [profile, jobs, questions] = await Promise.all([getProfile(), getJobs(), getQuestions()])
  if (!profile) return (
    <main className="gate"><div><h1>This account has no job desk</h1>
      <p>Sign out, then sign in with the email address that owns this website.</p>
      <form action={signOut}><button className="btn main">Sign out</button></form></div></main>
  )
  return (
    <div className="shell">
      <Live />
      <aside>
        <Link href="/" className="brand"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" /><path d="M9 16.5l5 5 9-11" /></svg>Job desk</Link>
        <Nav links={[
          { href: '/', name: 'Today', count: jobs.filter(j => j.status === 'needs_you').length },
          { href: '/jobs', name: 'Jobs', count: jobs.filter(j => j.status === 'new').length },
          { href: '/applications', name: 'Applications' },
          { href: '/details', name: 'My details', count: questions.filter(q => !q.answer).length },
        ]} />
        <form action={signOut} className="out"><button>Sign out</button></form>
      </aside>
      <main>{children}</main>
    </div>
  )
}
