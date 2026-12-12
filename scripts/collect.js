import { writeFile, rename } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { sizes, units, orderURL, usdc, validateIssue } from '../site/model.js'

const ids = ['bonk','dogwifcoin','useless-3','fartcoin','comedian','book-of-meme','moo-deng',
  'popcat','zerebro','peanut-the-squirrel','cat-in-a-dogs-world','troll-2','neet',
  'gigachad-2','goatseus-maximus','pippin','chill-guy','ponke','wen-4']
const key = process.env.COINGECKO_API_KEY
const jup = process.env.JUPITER_API_KEY
const rpc = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const base = `https://${key ? 'pro-api' : 'api'}.coingecko.com/api/v3/`
const now = () => new Date().toISOString()

async function get(url, opts, name) {
  for (let i=0; i<3; i++) {
    const r = await fetch(url, { ...opts, signal:AbortSignal.timeout(15000), redirect:'error' })
      .catch(()=>null)
    if (r?.ok) return r.json()
    if (i === 2 || (r && r.status < 500 && r.status !== 429)) throw Error(`${name}: ${r?.status || 'network error'}`)
    await wait(2000 * (i+1))
  }
}
const cg = path => get(base + path, {headers:key ? {'x-cg-pro-api-key':key} : {}}, 'CoinGecko')
const list = await cg('coins/list?include_platform=true')
const mints = ids.map(id => list.find(coin => coin.id === id)?.platforms.solana)
if (mints.some(m=>!m) || new Set(mints).size !== ids.length) throw Error('Missing or duplicate mint')
const chain = await get(rpc, {
  method:'POST', headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getMultipleAccounts',
    params:[mints,{encoding:'jsonParsed',commitment:'finalized'}]})
}, 'Solana')
if (!chain.result) throw Error('Cannot verify SPL mints')
const marketPath = `coins/markets?vs_currency=usd&ids=${ids.join(',')}&precision=full`
const prices = await cg(marketPath)
const started = now()
const rows = ids.map((id,i) => {
  const p = prices.find(coin => coin.id === id)
  const mint = chain.result.value[i]?.data?.parsed
  if (mint?.type !== 'mint' || !mint.info.isInitialized || !p?.market_cap || !(p.current_price>0) ||
    !Number.isFinite(Date.parse(p.last_updated)) || Math.abs(Date.now()-Date.parse(p.last_updated))>900000) {
    throw Error(`Missing or stale mark or invalid mint: ${id}`)
  }
  return {id, ticker:p.symbol.toUpperCase(), mint:mints[i], decimals:mint.info.decimals,
    price:p.current_price, cap:p.market_cap, asOf:p.last_updated, quotes:{}}
})
let failures = 0
for (const row of rows) {
  for (const size of sizes) {
    const amount = units(size,row.price,row.decimals)
    try {
      const result = await get(orderURL(row.mint,amount), {headers:jup ? {'x-api-key':jup} : {}}, 'Jupiter')
      if (result.inputMint !== row.mint || result.outputMint !== usdc || result.inAmount !== amount ||
          !/^[1-9]\d*$/.test(result.outAmount) || result.swapMode!=='ExactIn') throw Error('Invalid quote')
      const venues = [...new Set(result.routePlan.map(leg=>leg.swapInfo.label).filter(Boolean))]
      row.quotes[size] = {amount, out:result.outAmount, at:now(), venues}
    } catch (e) {
      console.warn(row.id,size,e.message)
      row.quotes[size] = {amount,at:now(),out:null}
      if (++failures > 5) throw Error('Not enough routes; previous issue preserved')
    }
    await wait(1050)
  }
  console.log(row.ticker, sizes.map(k=>row.quotes[k].out ? row.quotes[k].out/1e6 : null))
}
const report = validateIssue({started, finished:now(), slot:chain.result.context.slot, marketPath, rows})
const path = process.env.ISSUE_OUT || 'site/issue.json'
await writeFile(path+'.tmp',JSON.stringify(report,null,2)+'\n')
await rename(path+'.tmp',path)
