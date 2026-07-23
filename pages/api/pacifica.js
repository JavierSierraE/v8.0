// pages/api/pacifica.js
// Fetches PAXG and GOLD prices from Pacifica's public REST API
// GET api.pacifica.fi/api/v1/info/prices — no auth required

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  res.setHeader('Cache-Control', 'no-store')

  try {
    const r = await fetch('https://api.pacifica.fi/api/v1/info/prices', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
    if (!r.ok) throw new Error(`Pacifica API ${r.status}`)
    const data = await r.json()

    // data.data is an array of { symbol, mark, mid, oracle, funding, ... }
    const prices = data.data || []
    const paxg = prices.find(p => p.symbol === 'PAXG' || p.symbol === 'PAXG-USD')
    const gold = prices.find(p => p.symbol === 'GOLD' || p.symbol === 'XAU' || p.symbol === 'XAUUSD')

    if (!paxg && !gold) {
      // Return all symbols so we can debug
      return res.status(200).json({
        ok: false,
        symbols: prices.map(p => p.symbol),
        paxg: null,
        gold: null,
      })
    }

    return res.status(200).json({
      ok: true,
      paxg: paxg ? {
        symbol:  paxg.symbol,
        mark:    parseFloat(paxg.mark),
        mid:     parseFloat(paxg.mid),
        oracle:  parseFloat(paxg.oracle),
        funding: parseFloat(paxg.funding),
        vol24h:  parseFloat(paxg.volume_24h),
      } : null,
      gold: gold ? {
        symbol:  gold.symbol,
        mark:    parseFloat(gold.mark),
        mid:     parseFloat(gold.mid),
        oracle:  parseFloat(gold.oracle),
        funding: parseFloat(gold.funding),
        vol24h:  parseFloat(gold.volume_24h),
      } : null,
      timestamp: Date.now(),
    })
  } catch (err) {
    console.error('Pacifica error:', err.message)
    return res.status(200).json({ ok: false, error: err.message, paxg: null, gold: null })
  }
}
