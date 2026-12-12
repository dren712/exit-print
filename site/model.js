export const sizes = [100, 1000, 10000, 100000]
export const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const tieShare = 0.005
export const capGap = 0.01
export function units(size, price, decimals) {
  if (!(price > 0 && Number.isFinite(price) && Number.isInteger(decimals) && decimals >= 0 && decimals <= 18)) throw Error('Invalid mark or mint')
  const [base, exp] = String(price).split('e')
  const places = (base.split('.')[1] || '').length - Number(exp || 0) + decimals
  const amount = BigInt(size) * 10n ** BigInt(Math.max(0, places)) /
    (BigInt(base.replace('.', '')) * 10n ** BigInt(Math.max(0, -places)))
  if (amount < 1n || amount >= 2n ** 64n) throw Error('Amount outside SPL range')
  return String(amount)
}
export function orderURL(mint, amount) {
  return `https://api.jup.ag/swap/v2/order?${new URLSearchParams({inputMint:mint, outputMint:usdc, amount})}`
}
export function proceeds(row, size) {
  const quote = row.quotes[size]
  return quote?.out ? Number(quote.out) / 1e6 : null
}
function makePairs(rows, size, maxCapRatio) {
  const valid = rows.filter(r => proceeds(r, size) !== null)
  const choices = []
  for (const a of valid) for (const b of valid) {
    if (a.cap >= b.cap * (1 + capGap) && a.cap <= b.cap * maxCapRatio) {
      const difference = proceeds(b, size) - proceeds(a, size)
      choices.push({a, b, difference, decisive: Math.abs(difference) >= tieShare * size})
    }
  }
  return choices.sort((x,y) => Math.abs(y.difference) - Math.abs(x.difference))
}
export const pairs = (rows,size) => makePairs(rows, size, 1.25)
export const allPairs = (rows,size) => makePairs(rows, size, Infinity)
export const pair = (rows,size) => pairs(rows,size)[0]

function summary(choices) {
  const decisive = choices.filter(p => p.decisive)
  return {
    pairs: choices.length,
    decisive: decisive.length,
    reversals: decisive.filter(p => p.difference > 0).length
  }
}
export function stats(rows,size) {
  return {band:summary(pairs(rows,size)), all:summary(allPairs(rows,size))}
}

const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function decodeBase58(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{1,44}$/.test(value)) return null
  let number = 0n
  for (const char of value) number = number * 58n + BigInt(base58.indexOf(char))
  const bytes = []
  while (number > 0n) {
    bytes.unshift(Number(number & 255n))
    number >>= 8n
  }
  const zeroes = value.match(/^1*/)[0].length
  return [...Array(zeroes).fill(0), ...bytes]
}
function validTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString() === value
}

export function validateIssue(issue) {
  const {rows,started,finished,marketPath,slot}=issue
  const start=Date.parse(started), end=Date.parse(finished)
  if (!validTimestamp(started) || !validTimestamp(finished) ||
      !Number.isSafeInteger(slot) || slot<1 || !Number.isFinite(start+end) ||
      end<start || end-start>300000 || !Array.isArray(rows) ||
      rows.length<10 ||
      new Set(rows.map(r=>r.mint)).size!==rows.length ||
      new Set(rows.map(r=>r.id)).size!==rows.length ||
      new Set(rows.map(r=>r.ticker)).size!==rows.length ||
      marketPath!==`coins/markets?vs_currency=usd&ids=${rows.map(r=>r.id).join(',')}&precision=full`) {
    throw Error('Invalid issue header')
  }
  for(const row of rows) {
    const mint=decodeBase58(row.mint)
    if (!/^[a-z0-9-]+$/.test(row.id) || !/^[A-Z0-9]+$/.test(row.ticker) ||
        !mint || mint.length!==32 || row.mint===usdc ||
        row.mint==='11111111111111111111111111111111' || !Number.isFinite(row.cap) ||
        row.cap<=0 || !validTimestamp(row.asOf) ||
        !(Math.abs(Date.parse(row.asOf)-start)<=900000)) throw Error('Invalid mark')
    for(const k of sizes) {
      const q=row.quotes[k], time=Date.parse(q.at)
      if (!validTimestamp(q.at) || !(time>=start && time<=end) ||
          q.amount!==units(k,row.price,row.decimals) ||
          (q.out!==null && (typeof q.out!=='string' || !/^[1-9]\d*$/.test(q.out) ||
            !Number.isSafeInteger(Number(q.out)) || Number(q.out)/1e6>1.05*k ||
            !Array.isArray(q.venues)))) throw Error('Invalid quote')
    }
  }
  if(sizes.some(k=>rows.filter(r=>r.quotes[k].out!==null).length*5<rows.length*4))
    throw Error('Insufficient quotes')
  if(stats(rows,100000).band.decisive<5) throw Error('Insufficient matchups')
  return issue
}
