// Wide survey: CoinGecko's Solana meme category, marks refreshed per batch, Jupiter indicative quotes.
import { writeFile, rename, mkdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { sizes, units, orderURL, usdc } from '../site/model.js'

const limit = Number(process.env.SURVEY_LIMIT || 300), batch = 25
const key = process.env.COINGECKO_API_KEY, jup = process.env.JUPITER_API_KEY
const rpc = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const base = `https://${key ? 'pro-api' : 'api'}.coingecko.com/api/v3/`
const now = () => new Date().toISOString()

async function get(url, opts, name) {
  for (let i=0; i<4; i++) {
    const r = await fetch(url, { ...opts, signal:AbortSignal.timeout(15000), redirect:'error' }).catch(()=>null)
    if (r?.ok) return r.json()
    if (i === 3 || (r && r.status < 500 && r.status !== 429)) throw Error(`${name}: ${r?.status || 'network error'}`)
    await wait(5000 * (i+1))
  }
}
const cg = path => get(base + path, {headers:key ? {'x-cg-pro-api-key':key} : {}}, 'CoinGecko')
const categoryPath = 'coins/markets?vs_currency=usd&category=solana-meme-coins&order=market_cap_desc&per_page=250&precision=full&page='
const list = await cg('coins/list?include_platform=true')
const mintOf = new Map(list.filter(c=>c.platforms?.solana).map(c=>[c.id,c.platforms.solana]))
const listed = []
for (let page=1; page<=3 && listed.length<limit; page++) {
  const got = await cg(categoryPath+page)
  listed.push(...got.filter(c=>c.market_cap>0 && mintOf.has(c.id)))
  if (got.length<250) break
  await wait(3000)
}
const chosen = listed.slice(0,limit)
const started = now(), rows = []
let slot
for (let i=0; i<chosen.length; i+=batch) {
  const part = chosen.slice(i,i+batch), mints = part.map(c=>mintOf.get(c.id))
  const chain = await get(rpc, {method:'POST', headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getMultipleAccounts',params:[mints,{encoding:'jsonParsed',commitment:'finalized'}]})}, 'Solana')
  if (!chain.result) throw Error('Cannot verify SPL mints')
  slot ??= chain.result.context.slot
  const marks = await cg(`coins/markets?vs_currency=usd&ids=${part.map(c=>c.id).join(',')}&precision=full`)
  for (const [j,c] of part.entries()) {
    const p = marks.find(m=>m.id===c.id), mint = chain.result.value[j]?.data?.parsed
    const row = {id:c.id, ticker:String(c.symbol).toUpperCase(), mint:mints[j], skipped:null, quotes:{}}
    if (mint?.type!=='mint' || !mint.info.isInitialized) row.skipped='not an initialized SPL mint'
    else if (!(p?.current_price>0) || !(p.market_cap>0)) row.skipped='no CoinGecko mark'
    else if (Math.abs(Date.now()-Date.parse(p.last_updated))>900000) row.skipped='CoinGecko mark older than 15 minutes'
    if (row.skipped) { rows.push(row); continue }
    Object.assign(row,{decimals:mint.info.decimals, price:p.current_price, cap:p.market_cap,
      fdv:p.fully_diluted_valuation ?? null, volume:p.total_volume ?? null, asOf:p.last_updated})
    for (const size of sizes) {
      let amount = null
      try {
        amount = units(size,row.price,row.decimals)
        const r = await get(orderURL(row.mint,amount), {headers:jup ? {'x-api-key':jup} : {}}, 'Jupiter')
        if (r.inputMint!==row.mint || r.outputMint!==usdc || r.inAmount!==amount || !/^[1-9]\d*$/.test(r.outAmount) || r.swapMode!=='ExactIn') throw Error('Invalid quote')
        row.quotes[size] = {amount, out:r.outAmount, at:now()}
      } catch (e) { row.quotes[size] = {amount, out:null, at:now(), why:e.message} }
      await wait(1050)
    }
    rows.push(row)
    console.log(rows.length, row.ticker, sizes.map(k=>row.quotes[k].out ? row.quotes[k].out/1e6 : null))
  }
}
const out = process.env.SURVEY_OUT || 'site/survey.json'
await mkdir('archive',{recursive:true})
await writeFile(out+'.tmp', JSON.stringify({started, finished:now(), slot, categoryPath, limit, rows})+'\n')
await rename(out+'.tmp', out)
