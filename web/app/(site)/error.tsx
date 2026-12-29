'use client'
export default function Problem({ reset }: { reset: () => void }) {
  return <div className="empty"><h1>Your jobs could not be loaded</h1><p>The database may be asleep or offline. Try again in a minute.</p><button className="btn main" onClick={reset}>Try again</button></div>
}
