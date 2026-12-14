import { NextRequest, NextResponse } from 'next/server'
import { XMLParser } from 'fast-xml-parser'
import { supabaseAdmin } from '../../../lib/supabase-admin'

const FEEDS = [
  { name: 'CNBC Top News', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114' },
  { name: 'CNBC Finance', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
  { name: 'CNBC Market Insider', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20409666' },
  { name: 'MarketWatch Top Stories', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { name: 'MarketWatch MarketPulse', url: 'https://feeds.content.dowjones.io/public/rss/mw_marketpulse' },
  { name: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
]

const parser = new XMLParser({ ignoreAttributes: false })

function clean(text: unknown, max = 300) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

async function readFinnhub() {
  const key = process.env.FINNHUB_API_KEY
  if (!key) throw new Error('missing FINNHUB_API_KEY')
  const res = await fetch(
    `https://finnhub.io/api/v1/news?category=general&token=${key}`,
    { cache: 'no-store', signal: AbortSignal.timeout(8000) }
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const items = await res.json()
  if (!Array.isArray(items)) throw new Error('unexpected response')

  return items
    .map((a: any) => ({
      headline: clean(a.headline, 300),
      summary: clean(a.summary),
      source: a.source ? `${a.source} (via Finnhub)` : 'Finnhub',
      url: String(a.url ?? '').trim(),
      published_at: a.datetime ? new Date(a.datetime * 1000).toISOString() : null,
      tickers: a.related
        ? String(a.related).split(',').map((s: string) => s.trim()).filter(Boolean)
        : ([] as string[]),
    }))
    .filter((r: any) => r.headline && r.url.startsWith('http'))
}

async function readFeed(feed: { name: string; url: string }) {
  const res = await fetch(feed.url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MarketPulseBot/1.0)' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const xml = await res.text()
  const parsed = parser.parse(xml)
  const raw = parsed?.rss?.channel?.item ?? []
  const items = Array.isArray(raw) ? raw : [raw]

  return items
    .map((item: any) => {
      const link = String(item.link?.['#text'] ?? item.link ?? item.guid?.['#text'] ?? item.guid ?? '').trim()
      const date = item.pubDate ? new Date(item.pubDate) : null
      return {
        headline: clean(item.title, 300),
        summary: clean(item.description),
        source: feed.name,
        url: link,
        published_at: date && !isNaN(date.getTime()) ? date.toISOString() : null,
        tickers: [] as string[],
      }
    })
    .filter((r: any) => r.headline && r.url.startsWith('http'))
}

export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET
  const bearer = request.headers.get('authorization')
  const secret = request.nextUrl.searchParams.get('secret')
  if (!expected || (bearer !== `Bearer ${expected}` && secret !== expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const sources = [
    { name: 'Finnhub', read: readFinnhub },
    ...FEEDS.map((f) => ({ name: f.name, read: () => readFeed(f) })),
  ]

  const results = await Promise.allSettled(sources.map((s) => s.read()))

  const report: Record<string, string> = {}
  const byUrl = new Map<string, any>()
  results.forEach((r, i) => {
    const name = sources[i].name
    if (r.status === 'fulfilled') {
      report[name] = `${r.value.length} items`
      r.value.forEach((row: any) => byUrl.set(row.url, row))
    } else {
      report[name] = `failed: ${String(r.reason?.message ?? r.reason)}`
    }
  })

  const rows = Array.from(byUrl.values())
  if (rows.length === 0) {
    return NextResponse.json({ error: 'no stories fetched', report }, { status: 502 })
  }

  const { error } = await supabaseAdmin
    .from('stories')
    .upsert(rows, { onConflict: 'url', ignoreDuplicates: true })

  if (error) {
    return NextResponse.json({ error: error.message, report }, { status: 500 })
  }

  return NextResponse.json({ ok: true, fetched: rows.length, report })
}
