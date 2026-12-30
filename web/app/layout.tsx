import type { Metadata, Viewport } from 'next'
import './site.css'

export const metadata: Metadata = {
  title: 'Job desk',
  description: 'A private job application website.',
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#0f2a22' }, { media: '(prefers-color-scheme: dark)', color: '#0b1713' }] }

export default function Layout({ children }: { children: React.ReactNode }) {
  const db = process.env.NEXT_PUBLIC_SUPABASE_URL
  return <html lang="en"><head>{db && <link rel="preconnect" href={db} crossOrigin="anonymous" />}</head><body>{children}</body></html>
}
