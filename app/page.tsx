import { Suspense } from 'react'
import { supabase } from '../lib/supabase'

async function Stories() {
  const { data: stories, error } = await supabase
    .from('stories')
    .select('*')
    .order('impact_score', { ascending: false })
    .limit(50)

  if (error) {
    return <p>Error: {error.message}</p>
  }

  return (
    <>
      {stories?.map((s) => (
        <article key={s.id} className="mb-3 rounded border p-4">
          <div className="text-sm font-semibold">Impact: {s.impact_score}</div>
          <h2 className="text-lg font-medium">{s.headline}</h2>
          <p className="text-sm text-gray-500">{s.source}</p>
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
