import type { NextConfig } from 'next'

const db = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const config: NextConfig = {
  poweredByHeader: false,
  // One prepared page serves every address, so opening any of them needs no server work.
  rewrites: async () => ['/jobs', '/jobs/:id(\\d+)', '/applications', '/skills', '/details', '/login'].map(source => ({ source, destination: '/' })),
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      // The page may only talk to itself and its database.
      { key: 'Content-Security-Policy', value: `connect-src 'self' ${db}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` },
    ],
  }],
}
export default config
