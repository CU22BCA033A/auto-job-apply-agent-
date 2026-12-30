import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  // Going back to a page seen in the last 30 seconds is instant. Any change you save clears this.
  experimental: { staleTimes: { dynamic: 30 } },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ],
  }],
}
export default config
