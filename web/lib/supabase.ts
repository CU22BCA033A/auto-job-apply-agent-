import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(url && key)

export async function supabase() {
  const jar = await cookies()
  return createServerClient(url!, key!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        // Server components can't set cookies. proxy.ts refreshes them instead.
        try { list.forEach(({ name, value, options }) => jar.set(name, value, options)) } catch {}
      },
    },
  })
}

/** The database client, for a signed-in visitor. Everyone else goes to the sign-in page. */
export const signedIn = cache(async () => {
  if (!configured) redirect('/login')
  const db = await supabase()
  const { data } = await db.auth.getClaims()
  if (!data?.claims) redirect('/login')
  return db
})
