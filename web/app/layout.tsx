import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/figtree'
import './site.css'

export const metadata: Metadata = {
  title: { default: 'Job desk', template: '%s | Job desk' },
  description: 'A private job application website.',
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f4f6fc' }, { media: '(prefers-color-scheme: dark)', color: '#0c1122' }] }

// Every page is private, so none is prepared in advance.
export const dynamic = 'force-dynamic'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
