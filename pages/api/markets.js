// pages/api/markets.js
// Fetches today's football markets from Polymarket, grouped by match (team pair).
//
// KEY INSIGHT from debug data:
// Polymarket creates SEPARATE EVENTS for each market type:
//   "Club Bolívar vs. Grêmio FBPA"               → moneyline
//   "Club Bolívar vs. Grêmio FBPA - Exact Score" → exact scores
//   "Club Bolívar vs. Grêmio FBPA - Total Goals" → over/under totals
//   "Club Bolívar vs. Grêmio FBPA - Both Teams"  → BTTS
//
// We fetch ALL soccer events, then group them by team pair (homeTeam + awayTeam).
// Within each group, we collect scoreMarkets and totalMarkets separately.

const GAMMA = 'https://gamma-api.polymarket.com'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  try {
    const matches = await fetchGroupedMatches()
    return res.status(200).json({ markets: matches, ok: true, count: matches.length })
  } catch (err) {
    console.error('markets error:', err.message)
    return res.status(200).json({ markets: MOCK_MATCHES, ok: false, mock: true })
  }
}

async function fetchGroupedMatches() {
  const now   = new Date()
  const start = new Date(now.getTime() -  6 * 3600 * 1000).toISOString()
  const end   = new Date(now.getTime() + 48 * 3600 * 1000).toISOString()

  // Fetch up to 500 events — we need all of them to find all market types
  const url = `${GAMMA}/events?` + new URLSearchParams({
    active: 'true', closed: 'false', limit: '500', tag_slug: 'soccer',
    end_date_min: start, end_date_max: end,
    order: 'endDate', ascending: 'true',
  })

  const r = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  })
  if (!r.ok) throw new Error(`Gamma /events: ${r.status}`)

  const events = await r.json()
  if (!Array.isArray(events)) throw new Error('Bad response')

  // Group events by team pair key
  // matchKey = "TeamA|||TeamB" (alphabetical so order doesn't matter for lookup)
  const matchMap = new Map() // matchKey → match entry

  for (const event of events) {
    const subMarkets = (event.markets || []).filter(m => m.active !== false && m.closed !== true)
    if (!subMarkets.length) continue

    // Extract team names from event title
    const { homeTeam, awayTeam } = extractTeams(event.title || '')
    if (!homeTeam || !awayTeam) continue

    // Canonical key: sort team names so "A vs B" and "B vs A" map to same key
    const matchKey = [homeTeam, awayTeam].sort().join('|||')

    // Get or create match entry
    if (!matchMap.has(matchKey)) {
      matchMap.set(matchKey, {
        id:           event.id,
        slug:         event.slug || String(event.id),
        title:        `${homeTeam} vs. ${awayTeam}`,
        homeTeam,
        awayTeam,
        endDate:      event.endDate || '',
        live:         event.live  || false,
        ended:        event.ended || false,
        url:          `https://polymarket.com/event/${event.slug || event.id}`,
        volume:       0,
        liquidity:    0,
        scoreMarkets: [],
        totalMarkets: [],
      })
    }

    const match = matchMap.get(matchKey)

    // Update live/ended if any event is live
    if (event.live)  match.live  = true
    if (event.ended) match.ended = true
    // Use earliest endDate
    if (!match.endDate || (event.endDate && event.endDate < match.endDate))
      match.endDate = event.endDate

    // Classify each sub-market
    for (const m of subMarkets) {
      const tokens = parseTokens(m)
      const smt    = (m.sportsMarketType || '').toLowerCase()
      const vol    = parseFloat(m.volume)    || 0
      const liq    = parseFloat(m.liquidity) || 0
      match.volume    += vol
      match.liquidity += liq

      // ── Exact score ──────────────────────────────────────────────────────
      if (smt === 'soccer_exact_score' || smt.includes('exact_score')) {
        const scoreMatch = (m.question || '').match(/(\d+)\s*[-–]\s*(\d+)/)
        match.scoreMarkets.push({
          marketId:   m.id,
          question:   m.question || '',
          scoreName:  scoreMatch ? `${scoreMatch[1]}-${scoreMatch[2]}` : null,
          yesTokenId: tokens.yesTokenId,
          noTokenId:  tokens.noTokenId,
          yesPrice:   tokens.yesPrice,
          volume: vol, liquidity: liq,
        })
        continue
      }

      // ── Totals: over/under goals ──────────────────────────────────────────
      // sportsMarketType can be: soccer_team_full_game_total, soccer_team_total_goals,
      // soccer_team_total_goals_first_half, soccer_game_total, or similar
      // Also catch by question pattern: "Over X.5 goals", "Will there be over X.5"
      const isTotal = smt.includes('total') ||
                      /over\s+\d+\.5/i.test(m.question || '') ||
                      /under\s+\d+\.5/i.test(m.question || '')

      if (isTotal) {
        // Extract the line (0.5, 1.5, 2.5, etc.)
        const lineMatch = (m.question || '').match(/(\d+\.5)/)
        const line = lineMatch ? parseFloat(lineMatch[1]) : null

        // Detect Over vs Under
        const isOver  = /\bover\b/i.test(m.question || '')
        const isUnder = /\bunder\b/i.test(m.question || '')

        // Detect team scope
        // "FK ML Viciebsk Over 1.5 Goals" → home or away
        // "Over 2.5 Goals" → match total
        let teamScope = 'match'
        let teamName  = null
        const qLow = (m.question || '').toLowerCase()
        const hLow = homeTeam.toLowerCase().split(' ')[0]  // first word of home team
        const aLow = awayTeam.toLowerCase().split(' ')[0]  // first word of away team

        if (qLow.includes(hLow) && !qLow.startsWith('over') && !qLow.startsWith('under')) {
          teamScope = 'home'; teamName = homeTeam
        } else if (qLow.includes(aLow) && !qLow.startsWith('over') && !qLow.startsWith('under')) {
          teamScope = 'away'; teamName = awayTeam
        }

        match.totalMarkets.push({
          marketId:   m.id,
          question:   m.question || '',
          line,
          isOver,
          isUnder,
          teamScope,
          teamName,
          yesTokenId: tokens.yesTokenId,
          noTokenId:  tokens.noTokenId,
          yesPrice:   tokens.yesPrice,
          volume: vol, liquidity: liq,
        })
      }
    }
  }

  // Convert map to array, filter matches that have at least exact score markets
  return Array.from(matchMap.values())
    .filter(m => m.scoreMarkets.length > 0)
    .sort((a, b) => new Date(a.endDate) - new Date(b.endDate))
}

// Extract home/away from "Team A vs. Team B - Suffix" or "Team A vs Team B"
function extractTeams(title) {
  // Remove known suffixes
  const clean = title
    .replace(/\s*[-–—]\s*(Exact Score|Total Goals?|Totals?|Halftime|Second Half|Both Teams|First Team|BTTS|Result|More Markets|Spread|Moneyline|Props|Player Props|Corners|Cards|Yellow Cards).*$/i, '')
    .trim()

  const vsMatch = clean.match(/^(.+?)\s+vs\.?\s+(.+)$/i)
  if (!vsMatch) return { homeTeam: '', awayTeam: '' }
  return { homeTeam: vsMatch[1].trim(), awayTeam: vsMatch[2].trim() }
}

function parseTokens(m) {
  try {
    const tokenIds = JSON.parse(m.clobTokenIds  || '[]')
    const prices   = JSON.parse(m.outcomePrices || '[]')
    const outcomes = JSON.parse(m.outcomes      || '[]')
    const yesIdx   = outcomes.findIndex(o => o.toLowerCase() === 'yes')
    const noIdx    = outcomes.findIndex(o => o.toLowerCase() === 'no')
    return {
      yesTokenId: tokenIds[yesIdx >= 0 ? yesIdx : 0] || null,
      noTokenId:  tokenIds[noIdx  >= 0 ? noIdx  : 1] || null,
      yesPrice:   parseFloat(prices[yesIdx >= 0 ? yesIdx : 0]) || 0,
    }
  } catch { return { yesTokenId: null, noTokenId: null, yesPrice: 0 } }
}

// ── Mock data ─────────────────────────────────────────────────────────────────
const MOCK_MATCHES = [
  {
    id: 'mock-1', slug: 'viciebsk-sutjeska',
    title: 'FK ML Viciebsk vs. FK Sutjeska Nikšić',
    homeTeam: 'FK ML Viciebsk', awayTeam: 'FK Sutjeska Nikšić',
    endDate: new Date().toISOString(), live: true, ended: false,
    volume: 8500, liquidity: 1200,
    url: 'https://polymarket.com',
    scoreMarkets: [
      { marketId:'s1', question:'Exact Score: FK ML Viciebsk 0 - 0 FK Sutjeska?', scoreName:'0-0', yesTokenId:'st00', noTokenId:'sn00', yesPrice:0.08, volume:100, liquidity:20 },
      { marketId:'s2', question:'Exact Score: FK ML Viciebsk 1 - 0 FK Sutjeska?', scoreName:'1-0', yesTokenId:'st10', noTokenId:'sn10', yesPrice:0.18, volume:200, liquidity:40 },
      { marketId:'s3', question:'Exact Score: FK ML Viciebsk 0 - 1 FK Sutjeska?', scoreName:'0-1', yesTokenId:'st01', noTokenId:'sn01', yesPrice:0.12, volume:150, liquidity:30 },
      { marketId:'s4', question:'Exact Score: FK ML Viciebsk 1 - 1 FK Sutjeska?', scoreName:'1-1', yesTokenId:'st11', noTokenId:'sn11', yesPrice:0.14, volume:180, liquidity:35 },
      { marketId:'s5', question:'Exact Score: FK ML Viciebsk 2 - 0 FK Sutjeska?', scoreName:'2-0', yesTokenId:'st20', noTokenId:'sn20', yesPrice:0.10, volume:120, liquidity:25 },
      { marketId:'s6', question:'Exact Score: Any Other Score?', scoreName:null, yesTokenId:'stOth', noTokenId:'snOth', yesPrice:0.18, volume:80, liquidity:15 },
    ],
    totalMarkets: [
      { marketId:'t1', question:'Over 0.5 Goals?', line:0.5, isOver:true, isUnder:false, teamScope:'match', teamName:null, yesTokenId:'tt05', noTokenId:'tn05', yesPrice:0.95, volume:500, liquidity:80 },
      { marketId:'t2', question:'Over 1.5 Goals?', line:1.5, isOver:true, isUnder:false, teamScope:'match', teamName:null, yesTokenId:'tt15', noTokenId:'tn15', yesPrice:0.68, volume:450, liquidity:70 },
      { marketId:'t3', question:'Over 2.5 Goals?', line:2.5, isOver:true, isUnder:false, teamScope:'match', teamName:null, yesTokenId:'tt25', noTokenId:'tn25', yesPrice:0.35, volume:380, liquidity:60 },
      { marketId:'t4', question:'FK ML Viciebsk Over 0.5 Goals?', line:0.5, isOver:true, isUnder:false, teamScope:'home', teamName:'FK ML Viciebsk', yesTokenId:'th05', noTokenId:'nh05', yesPrice:0.88, volume:200, liquidity:32 },
      { marketId:'t5', question:'FK Sutjeska Over 0.5 Goals?', line:0.5, isOver:true, isUnder:false, teamScope:'away', teamName:'FK Sutjeska', yesTokenId:'ta05', noTokenId:'na05', yesPrice:0.72, volume:180, liquidity:29 },
    ],
  },
]
