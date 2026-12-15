import { Suspense } from 'react'
import { supabase } from '../lib/supabase'

async function Stories() {
  const { data: stories, error } = await supabase
    .from('stories')
    .select('*')
    .order('impact_score', { ascending: false, nullsFirst: false })
    .order('published_at', { ascending: false })
    .limit(50)

  if (error) {
    return <p>Error: {error.message}</p>
  }

  return (
    <>
      {stories?.map((s) => (
        <article key={s.id} className="mb-3 rounded border p-4">
          {s.impact_score != null && (
            <div className="mb-1 text-sm font-semibold">
              Impact: {s.impact_score}
              {s.direction && s.direction !== 'unclear' ? ' · ' + s.direction : ''}
            </div>
          )}
          <h2 className="text-lg font-medium">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {s.headline}
            </a>
          </h2>
          <p className="text-sm text-gray-500">
            {s.source}
            {s.published_at ? ' · ' + new Date(s.published_at).toLocaleString('en-GB') : ''}
          </p>
          {s.impact_reason && <p className="mt-1 text-sm text-gray-400">{s.impact_reason}</p>}
          {s.tickers?.length > 0 && (
            <p className="mt-1 text-xs text-gray-400">{s.tickers.join(', ')}</p>
          )}
        </article>
      ))}
    </>
  )
}

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Market Pulse</h1>
      <Suspense fallback={<p>Loading stories...</p>}>
        <Stories />
      </Suspense>
    </main>
  )
}
