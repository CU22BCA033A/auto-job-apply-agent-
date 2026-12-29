import type { Metadata } from 'next'
import { signIn } from '../actions'
import { Form } from '@/components/client'
import { configured } from '@/lib/supabase'

export const metadata: Metadata = { title: 'Sign in' }

export default function Login() {
  return <main className="gate"><div><h1>Job desk</h1>
    {configured ? <><p>This website is private. Sign in to see your jobs.</p>
      <Form action={signIn} button="Sign in" busy="Signing in" look="main big">
        <label><span>Email</span><input name="email" type="email" autoComplete="username" required /></label>
        <label><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label></Form></>
      : <p>Almost there. In Vercel, open Settings, then Environment Variables, add the two values from the setup guide, and deploy again.</p>}
  </div></main>
}
