// pages/api/debug.js — shows ALL events grouped by team pair so you can see
// what market types Polymarket has for each match today
// Visit: yourapp.vercel.app/api/debug?search=Viciebsk

const GAMMA = 'https://gamma-api.polymarket.com'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  res.setHeader('Cache-Control','no-store')

  const { search } = req.query

  try {
    const now   = new Date()
    const start = new Date(now.getTime() - 6  * 3600 * 1000).toISOString()
    const end   = new Date(now.getTime() + 48 * 3600 * 1000).toISOString()

    const url = `${GAMMA}/events?` + new URLSearchParams({
      active:'true', closed:'false', limit:'500', tag_slug:'soccer',
      end_date_min:start, end_date_max:end,
    })

    const r = await fetch(url, { headers:{Accept:'application/json'}, signal:AbortSignal.timeout(15000) })
    if (!r.ok) throw new Error(`${r.status}`)
    const events = await r.json()

    let filtered = Array.isArray(events) ? events : []
    if (search) {
      filtered = filtered.filter(e => (e.title||'').toLowerCase().includes(search.toLowerCase()))
    }

    const result = filtered.slice(0,50).map(ev => ({
      eventId:   ev.id,
      title:     ev.title,
      live:      ev.live,
      endDate:   ev.endDate,
      marketCount: (ev.markets||[]).length,
      markets: (ev.markets||[]).map(m => ({
        id:       m.id,
        question: m.question,
        smt:      m.sportsMarketType || '(none)',
        volume:   m.volume || 0,
        active:   m.active,
        tokens:   (() => {
          try {
            const t = JSON.parse(m.clobTokenIds||'[]')
            const o = JSON.parse(m.outcomes||'[]')
            return o.map((name,i)=>({name,tokenId:t[i]||null}))
          } catch { return [] }
        })(),
      }))
    }))

    return res.status(200).json({
      total: filtered.length,
      showing: result.length,
      hint: 'Add ?search=TeamName to filter',
      events: result,
      timestamp: new Date().toISOString(),
    })
  } catch(e) {
    return res.status(200).json({ error: e.message })
  }
}
