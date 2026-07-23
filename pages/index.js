// pages/index.js — Polymarket Football Scout v4
// Fixes: no YES data shown, no page reload on refresh, correct NO liquidity
import { useState, useEffect, useCallback, useRef } from 'react'
import Head from 'next/head'

const fmt  = n => Number(n||0).toLocaleString('es-ES')
const fmtK = n => n >= 1e6 ? `$${(n/1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n/1e3).toFixed(0)}K` : `$${fmt(n)}`
const fmtTime = d => new Date(d).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
const fmtDate = iso => {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleDateString('es-ES',{day:'2-digit',month:'2-digit'}) + ' ' +
         d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})
}

// ── PAXG / GOLD ticker ────────────────────────────────────────────────────────
function GoldTicker() {
  const [data,    setData]    = useState(null)
  const [status,  setStatus]  = useState('loading')
  const [symbols, setSymbols] = useState(null)

  const fetchPrices = useCallback(async () => {
    try {
      const r = await fetch('/api/pacifica')
      const d = await r.json()
      if (!d.ok && d.symbols) { setSymbols(d.symbols); setStatus('nosym'); return }
      if (!d.paxg && !d.gold) { setStatus('error'); return }
      setData(d); setStatus('ok')
    } catch { setStatus('error') }
  }, [])

  useEffect(() => {
    fetchPrices()
    const t = setInterval(fetchPrices, 10000)
    return () => clearInterval(t)
  }, [fetchPrices])

  const fmtP = p => p != null
    ? '$' + Number(p).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})
    : '—'

  if (status === 'loading') return (
    <div className="ticker ticker-gray">
      <span className="tk-lbl">PAXG</span><span className="tk-sep">·</span>
      <span className="tk-lbl">GOLD</span>
      <span style={{fontSize:10,color:'#475569',marginLeft:4}}>cargando…</span>
    </div>
  )

  if (status === 'nosym') return (
    <div className="ticker ticker-gray" title={`Símbolos en Pacifica: ${(symbols||[]).join(', ')}`}>
      <span style={{fontSize:10,color:'#475569'}}>PAXG/GOLD no en Pacifica</span>
    </div>
  )

  if (status === 'error' || !data) return (
    <div className="ticker ticker-gray">
      <span style={{fontSize:10,color:'#475569'}}>Pacifica sin conexión</span>
    </div>
  )

  const pp   = data.paxg?.mark ?? data.paxg?.mid ?? null
  const gp   = data.gold?.mark ?? data.gold?.mid ?? null
  const diff = (pp !== null && gp !== null) ? Math.abs(pp - gp) : null

  const color = diff === null ? 'gray' : diff >= 10 ? 'green' : diff <= 1 ? 'red' : 'gray'

  return (
    <div className={`ticker ticker-${color}`} title={diff != null ? `Diferencial: $${diff.toFixed(2)}` : ''}>
      <span className="tk-lbl">PAXG</span>
      <span className="tk-price">{fmtP(pp)}</span>
      <span className="tk-div"/>
      <span className="tk-lbl">GOLD</span>
      <span className="tk-price">{fmtP(gp)}</span>
      {diff !== null && <span className="tk-diff">Δ${diff.toFixed(2)}</span>}
    </div>
  )
}

function getImpossible(home, away, scoreMarkets) {
  return (scoreMarkets||[]).filter(m => {
    if (!m.scoreName) return false
    const [h, a] = m.scoreName.split('-').map(Number)
    if (isNaN(h)||isNaN(a)) return false
    if (h===0&&a===0) return false
    return h < home || a < away
  })
}

// ── Helper: which Total markets are already triggered (YES won) ───────────────
// A Total "Over X.5" is triggered when totalGoals > X
// Team totals: triggered when teamGoals > X
function getTriggeredTotals(home, away, totalMarkets) {
  if (!totalMarkets?.length) return []
  const totalGoals = home + away
  return totalMarkets.filter(m => {
    if (m.line === null) return false
    if (m.teamScope === 'match') return totalGoals > m.line
    if (m.teamScope === 'home')  return home > m.line
    if (m.teamScope === 'away')  return away > m.line
    // generic team — try to match by name is already done in markets.js
    return totalGoals > m.line
  })
}

// ── Generic Book Modal (works for both NO and YES) ────────────────────────────
function BookModal({ sm, book, mode = 'no', onClose }) {
  const isYES = mode === 'yes'
  const label = isYES ? 'YES' : 'NO'
  const color = isYES ? 'cy' : 'cg'

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-hdr">
          <div>
            <div className="modal-title">Libro de órdenes — Comprar {label}</div>
            <div className="modal-sub">
              <span className={`score-tag ${isYES?'score-tag-yes':''}`}>{sm.scoreName||sm.question?.slice(0,30)}</span>
              <span className="cd" style={{fontSize:11,marginLeft:6}}>{sm.question}</span>
            </div>
          </div>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        {!book && <div className="modal-loading">Cargando…</div>}

        {book && (<>
          <div className={`liq-banner ${book.hasLiquidity?'liq-yes':'liq-no'}`}>
            {book.hasLiquidity
              ? `✅  HAY LIQUIDEZ — $${fmt(book.liquidity)} USDC disponibles para comprar ${label}`
              : `⛔  SIN LIQUIDEZ — No hay órdenes disponibles para comprar ${label}`}
          </div>

          <div className="metrics">
            <div className="metric">
              <div className="metric-lbl">Mejor precio {label}</div>
              <div className={`metric-val ${color}`}>{book.bestPrice ? `$${book.bestPrice}` : '—'}</div>
            </div>
            <div className="metric">
              <div className="metric-lbl">USDC disponible</div>
              <div className="metric-val">{book.liquidity ? `$${fmt(book.liquidity)}` : '—'}</div>
            </div>
            <div className="metric">
              <div className="metric-lbl">Niveles</div>
              <div className="metric-val">{book.askCount ?? '—'}</div>
            </div>
          </div>

          <div className="no-book">
            <div className="no-book-lbl">ÓRDENES DISPONIBLES PARA COMPRAR {label}</div>
            {book.asks?.length > 0 ? (
              <div className="no-book-rows">
                <div className="no-book-header">
                  <span>Precio {label}</span><span>Tamaño (USDC)</span><span>Acum. (USDC)</span>
                </div>
                {book.asks.slice(0,10).reduce((acc, o, i) => {
                  const cumul = (acc[i-1]?.cumul||0) + o.size
                  return [...acc, {...o,cumul}]
                }, []).map((o,i) => (
                  <div key={i} className={`no-book-row ${i===0?'no-book-row-best':''}`}>
                    <span className={color}>${o.price.toFixed(4)}</span>
                    <span className="cd">{o.size.toFixed(0)}</span>
                    <span className="cd">{o.cumul.toFixed(0)}</span>
                  </div>
                ))}
              </div>
            ) : <div className="bempty">Sin órdenes disponibles</div>}
          </div>
          <div className="bnote">
            {isYES
              ? 'Comprar YES en un Over ya superado es casi seguro — verifica que el mercado no esté cerrado antes de operar.'
              : 'Cada fila es un nivel de precio donde puedes comprar NO. El precio más bajo aparece primero.'}
          </div>
        </>)}

        <a href={`https://polymarket.com/market/${sm.marketId}`}
           target="_blank" rel="noopener noreferrer" className="pm-btn">
          Abrir en Polymarket →
        </a>
      </div>
    </div>
  )
}

// ── Match card ────────────────────────────────────────────────────────────────
function MatchCard({ match }) {
  const [open,      setOpen]     = useState(false)
  const [home,      setHome]     = useState(0)
  const [away,      setAway]     = useState(0)
  // noBooks:  noTokenId  → book (for exact score NO scanning)
  // yesBooks: yesTokenId → book (for totals YES scanning)
  const [noBooks,   setNoBooks]  = useState({})
  const [yesBooks,  setYesBooks] = useState({})
  const [scanning,  setScanning] = useState(false)
  const [lastScan,  setLastScan] = useState(null)
  const [modal,     setModal]    = useState(null) // {sm, book, mode}

  const intervalRef = useRef(null)
  const homeRef = useRef(0); const awayRef = useRef(0); const openRef = useRef(false)
  useEffect(()=>{homeRef.current=home},[home])
  useEffect(()=>{awayRef.current=away},[away])
  useEffect(()=>{openRef.current=open},[open])

  const impossible = getImpossible(home, away, match.scoreMarkets)
  const triggered  = getTriggeredTotals(home, away, match.totalMarkets||[])

  // Batch fetch both NO (for impossible scores) and YES (for triggered totals)
  const fetchAll = useCallback(async (imp, trig) => {
    if (!imp.length && !trig.length) { setNoBooks({}); setYesBooks({}); return }
    setScanning(true)
    try {
      const noIds  = imp.map(m=>m.noTokenId).filter(Boolean)
      const yesIds = trig.map(m=>m.yesTokenId).filter(Boolean)

      const [noRes, yesRes] = await Promise.all([
        noIds.length ? fetch('/api/orderbook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tokenIds:noIds, mode:'no'})}).then(r=>r.json()) : Promise.resolve({}),
        yesIds.length? fetch('/api/orderbook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tokenIds:yesIds,mode:'yes'})}).then(r=>r.json()): Promise.resolve({}),
      ])
      setNoBooks(prev=>{const n={...prev};for(const[k,v]of Object.entries(noRes))n[k]=v;return n})
      setYesBooks(prev=>{const n={...prev};for(const[k,v]of Object.entries(yesRes))n[k]=v;return n})
      setLastScan(Date.now())
    } catch(e){console.error('fetchAll',e.message)}
    setScanning(false)
  },[])

  // Restart when score changes
  useEffect(()=>{
    if (!open) return
    if (home===0&&away===0){setNoBooks({});setYesBooks({});return}
    const imp  = getImpossible(home,away,match.scoreMarkets)
    const trig = getTriggeredTotals(home,away,match.totalMarkets||[])
    if (!imp.length&&!trig.length){setNoBooks({});setYesBooks({});return}
    setNoBooks({}); setYesBooks({})
    clearInterval(intervalRef.current)
    fetchAll(imp,trig)
    intervalRef.current=setInterval(()=>{
      if(!openRef.current)return
      fetchAll(
        getImpossible(homeRef.current,awayRef.current,match.scoreMarkets),
        getTriggeredTotals(homeRef.current,awayRef.current,match.totalMarkets||[])
      )
    },30000)
    return ()=>clearInterval(intervalRef.current)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[home,away,open])

  useEffect(()=>{if(!open){clearInterval(intervalRef.current);intervalRef.current=null}},[open])
  useEffect(()=>()=>clearInterval(intervalRef.current),[])

  const noHasResults  = Object.keys(noBooks).length>0
  const yesHasResults = Object.keys(yesBooks).length>0
  const noWithLiq     = impossible.filter(m=>noBooks[m.noTokenId]?.hasLiquidity===true)
  const noWithoutLiq  = impossible.filter(m=>noBooks[m.noTokenId]&&!noBooks[m.noTokenId].hasLiquidity)
  const yesWithLiq    = triggered.filter(m=>yesBooks[m.yesTokenId]?.hasLiquidity===true)
  const yesWithoutLiq = triggered.filter(m=>yesBooks[m.yesTokenId]&&!yesBooks[m.yesTokenId].hasLiquidity)

  const scoreCount = match.scoreMarkets?.length||0
  const totalCount = match.totalMarkets?.length||0

  return (
    <div className={`card${open?' card-open':''}`}>
      <button className="card-hdr" onClick={()=>setOpen(o=>!o)}>
        <div className="card-left">
          <div className="card-teams">
            {match.homeTeam||match.title}
            {match.awayTeam&&<span className="vs">vs</span>}
            {match.awayTeam}
          </div>
          <div className="card-meta">
            {match.live  &&<span className="badge-live">EN VIVO</span>}
            {match.ended &&<span className="badge-ended">FIN</span>}
            {match.endDate&&<span className="meta-d">hasta {fmtDate(match.endDate)}</span>}
            <span className="meta-n cd">{scoreCount} exactos · {totalCount} totales</span>
          </div>
        </div>
        <div className="card-right">
          <span className="card-vol">{fmtK(match.volume)}</span>
          <span className={`chev${open?' chev-up':''}`}>▼</span>
        </div>
      </button>

      {open && (
        <div className="card-body">

          {/* Score input */}
          <div className="score-box">
            <div className="team-col">
              <div className="team-lbl">{match.homeTeam||'Local'}</div>
              <div className="sc-ctrl">
                <button className="num-btn" onClick={()=>setHome(h=>Math.max(0,h-1))}>−</button>
                <span className="num">{home}</span>
                <button className="num-btn" onClick={()=>setHome(h=>h+1)}>+</button>
              </div>
            </div>
            <div className="sc-dash">–</div>
            <div className="team-col">
              <div className="team-lbl">{match.awayTeam||'Visitante'}</div>
              <div className="sc-ctrl">
                <button className="num-btn" onClick={()=>setAway(a=>Math.max(0,a-1))}>−</button>
                <span className="num">{away}</span>
                <button className="num-btn" onClick={()=>setAway(a=>a+1)}>+</button>
              </div>
            </div>
            <div className="status-pill">
              {home===0&&away===0&&<span className="cd" style={{fontSize:12}}>Introduce el marcador</span>}
              {(home>0||away>0)&&(impossible.length>0||triggered.length>0)&&(
                <span className={`status-txt ${scanning?'cy':lastScan?'cg':'cd'}`}>
                  {scanning?'Escaneando…':lastScan?`✓ ${fmtTime(lastScan)}`:'Iniciando…'}
                </span>
              )}
              {(home>0||away>0)&&impossible.length===0&&triggered.length===0&&(
                <span className="cd" style={{fontSize:12}}>Sin oportunidades con este marcador</span>
              )}
            </div>
          </div>

          {/* ── SECTION 1: Exact Score — buy NO ── */}
          {(home>0||away>0) && impossible.length>0 && (
            <div className="res-area">
              <div className="section-title">
                <span className="section-icon">🎯</span>
                <span>Resultado Exacto — Comprar <b>NO</b></span>
                <span className="section-hint cd">Resultados imposibles con el marcador actual</span>
              </div>

              {!noHasResults&&scanning&&(
                <div className="skel-grid">
                  {impossible.map(m=><div key={m.marketId} className="skel-row"><span className="skel-s">{m.scoreName}</span><div className="skel-bar"/></div>)}
                </div>
              )}

              {noHasResults&&(<>
                {noWithLiq.length>0&&(
                  <div className="res-sec">
                    <div className="res-lbl cg">✅ CON LIQUIDEZ PARA NO ({noWithLiq.length})</div>
                    <div className="res-grid">
                      {noWithLiq.map(m=>{
                        const b=noBooks[m.noTokenId]
                        return(
                          <button key={m.marketId} className="rcard rcard-yes" onClick={()=>setModal({sm:m,book:b,mode:'no'})}>
                            <div className="rcard-score">{m.scoreName}</div>
                            <div className="rcard-info">
                              <div className="rcard-price cg">${b.bestPrice??'—'}</div>
                              <div className="rcard-liq cd">${fmt(b.liquidity)} USDC</div>
                            </div>
                            <div className="rcard-arr cg">›</div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {noWithoutLiq.length>0&&(
                  <div className="res-sec">
                    <div className="res-lbl cd">⛔ SIN LIQUIDEZ ({noWithoutLiq.length})</div>
                    <div className="res-grid">
                      {noWithoutLiq.map(m=>(
                        <button key={m.marketId} className="rcard rcard-no" onClick={()=>setModal({sm:m,book:noBooks[m.noTokenId],mode:'no'})}>
                          <div className="rcard-score cd">{m.scoreName}</div>
                          <div className="rcard-info"><div className="cd" style={{fontSize:11}}>Sin órdenes</div></div>
                          <div className="rcard-arr cd">›</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="res-footer">
                  <span className="cd" style={{fontSize:11}}>
                    {impossible.length} imposibles · {noWithLiq.length} con liquidez NO
                    {lastScan&&` · ${fmtTime(lastScan)} · auto 30s`}
                  </span>
                  <button className="rescan-btn" onClick={()=>fetchAll(impossible,triggered)} disabled={scanning}>{scanning?'…':'↻'}</button>
                </div>
              </>)}
            </div>
          )}

          {/* ── SECTION 2: Totals — buy YES ── */}
          {(home>0||away>0) && (
            <div className="res-area" style={{marginTop:16,paddingTop:16,borderTop:'1px solid #1a2640'}}>
              <div className="section-title">
                <span className="section-icon">⚽</span>
                <span>Totales — Comprar <b>YES</b></span>
                <span className="section-hint cd">Overs ya superados con el marcador actual</span>
              </div>

              {(match.totalMarkets?.length||0) === 0 && (
                <div className="cd" style={{fontSize:12,padding:'8px 0',lineHeight:1.6}}>
                  Polymarket no tiene mercados de Totales para este partido.
                  Solo los publica para competiciones de alto perfil (Champions League, Premier League, La Liga, Mundial).
                </div>
              )}

              {triggered.length === 0 && (match.totalMarkets?.length||0) > 0 && (
                <div className="cd" style={{fontSize:12,padding:'8px 0'}}>
                  {match.totalMarkets.length} mercados de Totales encontrados · ningún Over superado con el marcador {home}–{away}
                </div>
              )}

              {triggered.length > 0 && (<>
                {!yesHasResults&&scanning&&(
                  <div className="skel-grid">
                    {triggered.map(m=><div key={m.marketId} className="skel-row"><span className="skel-s">Over {m.line}</span><div className="skel-bar"/></div>)}
                  </div>
                )}

                {yesHasResults&&(<>
                  {yesWithLiq.length>0&&(
                    <div className="res-sec">
                      <div className="res-lbl cy">✅ CON LIQUIDEZ PARA YES ({yesWithLiq.length})</div>
                      <div className="res-grid">
                        {yesWithLiq.map(m=>{
                          const b=yesBooks[m.yesTokenId]
                          const scopeLbl = m.teamScope==='home'?` (${match.homeTeam})`:m.teamScope==='away'?` (${match.awayTeam})`:' (partido)'
                          return(
                            <button key={m.marketId} className="rcard rcard-tot" onClick={()=>setModal({sm:m,book:b,mode:'yes'})}>
                              <div className="rcard-score rcard-score-tot">Over {m.line}{scopeLbl}</div>
                              <div className="rcard-info">
                                <div className="rcard-price cy">${b.bestPrice??'—'}</div>
                                <div className="rcard-liq cd">${fmt(b.liquidity)} USDC</div>
                              </div>
                              <div className="rcard-arr cy">›</div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {yesWithoutLiq.length>0&&(
                    <div className="res-sec">
                      <div className="res-lbl cd">⛔ SIN LIQUIDEZ ({yesWithoutLiq.length})</div>
                      <div className="res-grid">
                        {yesWithoutLiq.map(m=>(
                          <button key={m.marketId} className="rcard rcard-no" onClick={()=>setModal({sm:m,book:yesBooks[m.yesTokenId],mode:'yes'})}>
                            <div className="rcard-score cd">Over {m.line}</div>
                            <div className="rcard-info"><div className="cd" style={{fontSize:11}}>Sin órdenes</div></div>
                            <div className="rcard-arr cd">›</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="res-footer">
                    <span className="cd" style={{fontSize:11}}>
                      {triggered.length} overs superados · {yesWithLiq.length} con liquidez YES
                    </span>
                  </div>
                </>)}
              </>)}
            </div>
          )}

        </div>
      )}

      {modal&&<BookModal sm={modal.sm} book={modal.book} mode={modal.mode} onClose={()=>setModal(null)}/>}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Home() {
  // matches stored in a ref so refresh never triggers full re-render of cards
  const [matches,   setMatches]   = useState([])
  const [loading,   setLoading]   = useState(true)
  const [meta,      setMeta]      = useState({ok:null,mock:false,count:0})
  const [lastFetch, setLastFetch] = useState(null)
  const [search,    setSearch]    = useState('')

  const load = useCallback(async (silent=false) => {
    // silent=true: don't show spinner, don't reset matches (preserves card state)
    if (!silent) setLoading(true)
    try {
      const r    = await fetch('/api/markets')
      const data = await r.json()
      const mkts = data.markets||[]
      // Use functional update so React doesn't unmount/remount MatchCard components
      // that are already open — only add/remove entries, preserve existing ones by key
      setMatches(prev => {
        // Build new list but try to keep same object references for existing matches
        const prevMap = Object.fromEntries(prev.map(m=>[m.id, m]))
        return mkts.map(m => prevMap[m.id]
          ? { ...prevMap[m.id], live: m.live, ended: m.ended, volume: m.volume }
          : m
        )
      })
      setMeta({ok:data.ok, mock:!!data.mock, count:mkts.length})
      setLastFetch(Date.now())
    } catch(e) {
      console.error(e)
      if (!silent) setMeta({ok:false,mock:false,count:0})
    }
    if (!silent) setLoading(false)
  },[])

  // Initial load
  useEffect(()=>{ load() },[load])

  // Silent background refresh every 5 min — DOES NOT reset card state
  useEffect(()=>{
    const t = setInterval(()=>load(true), 5*60*1000)
    return ()=>clearInterval(t)
  },[load])

  const filtered = matches.filter(m=>{
    if (!search.trim()) return true
    const s=search.toLowerCase()
    return (m.title||'').toLowerCase().includes(s)||
           (m.homeTeam||'').toLowerCase().includes(s)||
           (m.awayTeam||'').toLowerCase().includes(s)
  })

  return (<>
    <Head>
      <title>Polymarket Football Scout</title>
      <meta name="viewport" content="width=device-width,initial-scale=1"/>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet"/>
    </Head>

    <header className="hdr">
      <div className="hdr-in">
        <div className="logo">⚽ Polymarket<span className="lga">Scout</span></div>
        <GoldTicker/>
        <div className="hdr-r">
          {meta.mock && <span className="bdemo">DEMO</span>}
          {!meta.mock&&meta.ok&&<span className="bok">API OK</span>}
          <span className="cd" style={{fontSize:12}}>{meta.count} partidos</span>
          {lastFetch && <span className="cd mono" style={{fontSize:11}}>{fmtTime(lastFetch)}</span>}
          <button className="rbtn" onClick={()=>load()} disabled={loading}>{loading?'…':'↻'}</button>
        </div>
      </div>
    </header>

    <main className="main">
      <div className="intro">
        <h1 className="intro-h">Escáner de Resultado Exacto</h1>
        <p className="intro-p">Partidos activos en Polymarket hoy. Introduce el marcador actual y la app escanea en tiempo real qué resultados imposibles tienen liquidez para comprar NO.</p>
      </div>

      {meta.ok===false&&!meta.mock&&(
        <div className="api-warn">⚠️ No se pudieron cargar mercados reales de Polymarket. Mostrando datos de ejemplo.</div>
      )}

      <div className="search-row">
        <input className="search" placeholder="Buscar partido o equipo…" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>

      {loading ? (
        <div className="loading"><div className="spinner"/>Cargando partidos…</div>
      ) : filtered.length===0 ? (
        <div className="empty">
          {matches.length===0 ? (<>
            <div style={{fontSize:36,marginBottom:14,opacity:.35}}>⚽</div>
            <div style={{fontSize:16,fontWeight:600,color:'#475569',marginBottom:8}}>No hay mercados de resultado exacto para hoy</div>
            <div style={{fontSize:13,color:'#334155',lineHeight:1.7,maxWidth:400,margin:'0 auto'}}>
              Polymarket publica estos mercados unas horas antes de partidos importantes.
              Consulta en{' '}
              <a href="https://polymarket.com/sports/soccer/games" target="_blank" rel="noopener noreferrer" style={{color:'#4ade80',textDecoration:'underline'}}>
                polymarket.com/sports/soccer
              </a>
            </div>
          </>) : (
            <div style={{fontSize:14,color:'#475569'}}>Sin resultados para &ldquo;{search}&rdquo;</div>
          )}
        </div>
      ) : (
        <div className="mlist">
          {filtered.map(m=><MatchCard key={m.id} match={m}/>)}
        </div>
      )}
    </main>

    <style>{`
      .cg{color:#4ade80}.cr{color:#f87171}.cd{color:#64748b}.cy{color:#fbbf24}
      .mono{font-family:'JetBrains Mono',monospace}

      /* Ticker */
      .ticker{display:flex;align-items:center;gap:6px;padding:5px 12px;border-radius:8px;border:1px solid;font-size:12px;font-family:'JetBrains Mono',monospace;transition:all .3s}
      .ticker-gray{background:rgba(100,116,139,.08);border-color:rgba(100,116,139,.2);color:#64748b}
      .ticker-green{background:rgba(74,222,128,.1);border-color:rgba(74,222,128,.35);color:#4ade80;box-shadow:0 0 12px rgba(74,222,128,.15)}
      .ticker-red{background:rgba(248,113,113,.1);border-color:rgba(248,113,113,.35);color:#f87171;box-shadow:0 0 12px rgba(248,113,113,.15)}
      .tk-lbl{font-size:9px;font-weight:800;letter-spacing:.08em;opacity:.7}
      .tk-price{font-size:13px;font-weight:700}
      .tk-div{width:1px;height:14px;background:currentColor;opacity:.2;margin:0 2px}
      .tk-diff{font-size:10px;font-weight:700;margin-left:2px;opacity:.85}
      .tk-sep{opacity:.3}

      .hdr{position:sticky;top:0;z-index:80;background:rgba(5,8,15,.96);backdrop-filter:blur(12px);border-bottom:1px solid #0f172a}
      .hdr-in{max-width:860px;margin:0 auto;height:52px;padding:0 18px;display:flex;align-items:center;justify-content:space-between}
      .logo{font-size:16px;font-weight:700;letter-spacing:-.02em}.lga{color:#4ade80}
      .hdr-r{display:flex;align-items:center;gap:10px}
      .bdemo{font-size:10px;font-weight:800;padding:2px 7px;border-radius:4px;background:rgba(251,191,36,.15);color:#fbbf24;border:1px solid rgba(251,191,36,.3)}
      .bok{font-size:10px;font-weight:800;padding:2px 7px;border-radius:4px;background:rgba(74,222,128,.1);color:#4ade80;border:1px solid rgba(74,222,128,.25)}
      .rbtn{width:28px;height:28px;border-radius:7px;background:rgba(255,255,255,.05);color:#94a3b8;font-size:15px;display:flex;align-items:center;justify-content:center;cursor:pointer;border:none;transition:background .15s}
      .rbtn:hover{background:rgba(255,255,255,.1)}.rbtn:disabled{opacity:.4;cursor:default}

      .main{max-width:860px;margin:0 auto;padding:28px 18px 80px}
      .intro{margin-bottom:22px}
      .intro-h{font-size:20px;font-weight:700;color:#f1f5f9;margin-bottom:6px;letter-spacing:-.02em}
      .intro-p{font-size:13px;color:#64748b;line-height:1.65;max-width:560px}
      .api-warn{background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.25);border-radius:10px;padding:11px 15px;font-size:13px;color:#fbbf24;margin-bottom:16px}
      .search-row{margin-bottom:16px}
      .search{width:100%;background:#0c1322;border:1px solid #1e293b;border-radius:9px;padding:9px 14px;font-size:14px;color:#e2e8f0;outline:none;transition:border-color .15s;font-family:inherit}
      .search:focus{border-color:rgba(74,222,128,.4)}.search::placeholder{color:#334155}
      .loading{display:flex;align-items:center;gap:10px;padding:60px 0;color:#475569;font-size:14px;justify-content:center}
      .spinner{width:18px;height:18px;border:2px solid #1e293b;border-top-color:#4ade80;border-radius:50%;animation:spin .8s linear infinite;flex-shrink:0}
      @keyframes spin{to{transform:rotate(360deg)}}
      .empty{padding:60px 0;text-align:center}
      .mlist{display:flex;flex-direction:column;gap:6px}

      /* Card */
      .card{background:#0b1221;border:1px solid #1a2640;border-radius:14px;overflow:hidden;transition:border-color .2s}
      .card-open{border-color:rgba(74,222,128,.35)}
      .card-hdr{width:100%;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:14px 18px;text-align:left;color:inherit;background:none;border:none;cursor:pointer;transition:background .15s}
      .card-hdr:hover{background:rgba(255,255,255,.02)}
      .card-left{flex:1;min-width:0}
      .card-teams{font-size:15px;font-weight:700;color:#e2e8f0;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px}
      .vs{font-size:10px;color:#334155;font-weight:400;text-transform:uppercase;letter-spacing:.06em}
      .card-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .badge-live{font-size:9px;font-weight:800;padding:2px 6px;border-radius:4px;background:rgba(74,222,128,.15);color:#4ade80;letter-spacing:.07em;animation:blink 2s infinite}
      .badge-ended{font-size:9px;font-weight:700;padding:2px 6px;border-radius:4px;background:rgba(100,116,139,.15);color:#64748b}
      @keyframes blink{0%,100%{opacity:1}50%{opacity:.5}}
      .meta-d{font-size:11px;color:#475569}.meta-n{font-size:11px}
      .card-right{display:flex;align-items:center;gap:10px;flex-shrink:0;padding-top:2px}
      .card-vol{font-size:13px;color:#475569;font-family:'JetBrains Mono',monospace}
      .chev{font-size:9px;color:#475569;transition:transform .2s;display:inline-block}
      .chev-up{transform:rotate(180deg)}
      .card-body{border-top:1px solid #1a2640;padding:16px}

      /* Score input */
      .score-box{display:flex;align-items:center;gap:10px;background:#070d1a;border:1px solid #1a2640;border-radius:12px;padding:14px 16px;margin-bottom:14px;flex-wrap:wrap}
      .team-col{display:flex;flex-direction:column;align-items:center;gap:7px;flex:1;min-width:90px}
      .team-lbl{font-size:12px;color:#94a3b8;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:130px}
      .sc-ctrl{display:flex;align-items:center;gap:10px}
      .num-btn{width:32px;height:32px;border-radius:7px;background:#111827;border:1px solid #1e293b;color:#e2e8f0;font-size:18px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:all .15s}
      .num-btn:hover{background:#1e293b}
      .num{font-size:32px;font-weight:700;font-family:'JetBrains Mono',monospace;color:#f1f5f9;min-width:28px;text-align:center}
      .sc-dash{font-size:24px;color:#1e293b;font-weight:300;flex-shrink:0}
      .status-pill{flex:1;min-width:110px;padding-left:10px;border-left:1px solid #1a2640;display:flex;align-items:center}
      .status-txt{font-size:12px;font-weight:500}

      /* Results */
      .res-area{margin-top:2px}
      .skel-grid{display:flex;flex-direction:column;gap:5px}
      .skel-row{display:flex;align-items:center;gap:10px;padding:9px 12px;background:#0d1528;border-radius:8px;animation:pulse .9s ease-in-out infinite}
      @keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
      .skel-s{font-size:15px;font-weight:700;font-family:'JetBrains Mono',monospace;color:#1e293b;min-width:46px}
      .skel-bar{flex:1;height:9px;background:#1e293b;border-radius:4px}
      .res-sec{margin-bottom:12px}
      .res-lbl{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;margin-bottom:7px}
      .res-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px}
      .rcard{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid;cursor:pointer;text-align:left;background:none;color:inherit;transition:all .15s;width:100%}
      .rcard:hover{transform:translateY(-1px)}
      .rcard-yes{background:rgba(74,222,128,.06);border-color:rgba(74,222,128,.2)}
      .rcard-yes:hover{background:rgba(74,222,128,.13);border-color:rgba(74,222,128,.45)}
      .rcard-no{background:rgba(255,255,255,.02);border-color:#1a2640}
      .rcard-no:hover{background:rgba(255,255,255,.04)}
      .rcard-score{font-size:17px;font-weight:700;font-family:'JetBrains Mono',monospace;color:#f1f5f9;min-width:44px}
      .rcard-info{flex:1;display:flex;flex-direction:column;gap:2px}
      .rcard-price{font-size:14px;font-weight:600}
      .rcard-liq{font-size:10px}
      .rcard-arr{font-size:16px;font-weight:700;flex-shrink:0}
      .res-footer{display:flex;align-items:center;justify-content:space-between;margin-top:8px;padding-top:8px;border-top:1px solid #1a2640}
      .rescan-btn{font-size:12px;color:#4ade80;background:rgba(74,222,128,.08);border:1px solid rgba(74,222,128,.2);border-radius:6px;padding:4px 10px;cursor:pointer;transition:background .15s}
      .rescan-btn:hover{background:rgba(74,222,128,.15)}.rescan-btn:disabled{opacity:.4;cursor:default}
      .section-title{display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}
      .section-icon{font-size:15px}
      .section-title b{color:#e2e8f0;font-size:13px;font-weight:700}
      .section-hint{font-size:11px;margin-left:auto}
      .score-tag-yes{color:#fbbf24!important}
      .rcard-tot{background:rgba(251,191,36,.06);border-color:rgba(251,191,36,.2)}
      .rcard-tot:hover{background:rgba(251,191,36,.12);border-color:rgba(251,191,36,.4)}
      .rcard-score-tot{font-size:13px!important;min-width:auto!important}

      /* Modal */
      .overlay{position:fixed;inset:0;background:rgba(0,0,0,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:200;padding:16px}
      .modal{background:#0b1221;border:1px solid #1e293b;border-radius:18px;padding:24px;width:100%;max-width:420px;max-height:90vh;overflow-y:auto}
      .modal-hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px}
      .modal-title{font-size:16px;font-weight:700;color:#f1f5f9;margin-bottom:4px}
      .modal-sub{display:flex;align-items:center;flex-wrap:wrap;gap:4px}
      .score-tag{font-family:'JetBrains Mono',monospace;color:#f87171;font-weight:700;font-size:15px}
      .close-btn{background:rgba(255,255,255,.06);border:none;color:#94a3b8;width:28px;height:28px;border-radius:7px;font-size:13px;cursor:pointer;flex-shrink:0}
      .modal-loading{text-align:center;padding:40px 0;color:#475569;font-size:13px}
      .liq-banner{border:1px solid;border-radius:10px;padding:11px 14px;font-size:13px;font-weight:600;margin-bottom:16px;line-height:1.4}
      .liq-yes{background:rgba(74,222,128,.08);border-color:rgba(74,222,128,.3);color:#4ade80}
      .liq-no{background:rgba(248,113,113,.08);border-color:rgba(248,113,113,.3);color:#f87171}
      .metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:16px}
      .metric{background:rgba(255,255,255,.03);border-radius:8px;padding:10px;text-align:center}
      .metric-lbl{font-size:9px;color:#475569;text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px}
      .metric-val{font-size:15px;font-weight:700;font-family:'JetBrains Mono',monospace;color:#e2e8f0}
      .no-book{margin-bottom:14px}
      .no-book-lbl{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:#475569;margin-bottom:8px}
      .no-book-rows{display:flex;flex-direction:column;gap:3px}
      .no-book-header{display:grid;grid-template-columns:1fr 1fr 1fr;padding:4px 8px;font-size:9px;color:#334155;font-weight:700;text-transform:uppercase;letter-spacing:.07em}
      .no-book-row{display:grid;grid-template-columns:1fr 1fr 1fr;padding:6px 8px;border-radius:6px;font-size:12px;font-family:'JetBrains Mono',monospace;background:rgba(255,255,255,.02)}
      .no-book-row-best{background:rgba(74,222,128,.06);border:1px solid rgba(74,222,128,.15)}
      .bempty{font-size:12px;color:#334155;font-style:italic;padding:8px 0}
      .bnote{font-size:11px;color:#475569;line-height:1.55;background:rgba(255,255,255,.02);border-radius:7px;padding:8px 11px;margin-bottom:14px}
      .pm-btn{display:block;text-align:center;background:rgba(74,222,128,.1);border:1px solid rgba(74,222,128,.3);border-radius:9px;padding:11px;color:#4ade80;font-weight:600;font-size:14px;transition:background .15s;text-decoration:none}
      .pm-btn:hover{background:rgba(74,222,128,.18)}

      @media(max-width:540px){
        .metrics{grid-template-columns:repeat(2,1fr)}
        .score-box{padding:12px;gap:8px}
        .num{font-size:26px}.status-pill{min-width:80px}
        .res-grid{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
      }
    `}</style>
  </>)
}
