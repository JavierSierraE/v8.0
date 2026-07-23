// pages/api/orderbook.js
// Fetches orderbook for YES or NO side of a binary market.
//
// mode=no  (default): fetch NO token's ASKS → buy NO (for impossible exact scores)
// mode=yes           : fetch YES token's ASKS → buy YES (for already-triggered Totals)
//
// POST body: { tokenIds: [...], mode: 'no' | 'yes' }
// GET  ?tokenId=X&mode=no|yes

const CLOB = 'https://clob.polymarket.com'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'GET') {
    const { tokenId, mode = 'no' } = req.query
    if (!tokenId) return res.status(400).json({ error: 'Missing tokenId' })
    try   { return res.status(200).json(await fetchBook(tokenId, mode)) }
    catch  { return res.status(200).json(emptyBook(tokenId, mode)) }
  }

  if (req.method === 'POST') {
    let body = req.body
    if (typeof body === 'string') { try { body = JSON.parse(body) } catch(_){} }
    const { tokenIds, mode = 'no' } = body || {}
    if (!Array.isArray(tokenIds) || !tokenIds.length)
      return res.status(400).json({ error: 'Missing tokenIds' })

    const results = {}
    for (let i = 0; i < tokenIds.length; i += 10) {
      await Promise.all(tokenIds.slice(i, i+10).map(async tid => {
        try   { results[tid] = await fetchBook(tid, mode) }
        catch  { results[tid] = emptyBook(tid, mode) }
      }))
    }
    return res.status(200).json(results)
  }

  return res.status(405).end()
}

async function fetchBook(tokenId, mode) {
  const r = await fetch(
    `${CLOB}/book?token_id=${encodeURIComponent(tokenId)}`,
    { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) }
  )
  if (!r.ok) throw new Error(`CLOB ${r.status}`)
  const data = await r.json()

  // ASKS = people selling this token → you can BUY it here
  const asks = (data.asks || [])
    .map(o => ({ price: +o.price, size: +o.size }))
    .filter(o => o.price > 0 && o.size > 0)
    .sort((a, b) => a.price - b.price) // cheapest first

  const totalLiquidity = asks.reduce((s, o) => s + o.size, 0)
  const bestPrice      = asks.length > 0 ? asks[0].price : null

  return {
    tokenId,
    mode,
    asks,
    liquidity:    +totalLiquidity.toFixed(2),
    bestPrice:    bestPrice !== null ? +bestPrice.toFixed(4) : null,
    hasLiquidity: asks.length > 0 && totalLiquidity >= 5,
    askCount:     asks.length,
  }
}

function emptyBook(tokenId, mode) {
  return { tokenId, mode, asks: [], liquidity: 0, bestPrice: null, hasLiquidity: false, askCount: 0 }
}
