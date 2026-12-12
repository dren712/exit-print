export const sizes = [100, 1000, 10000, 100000]
export const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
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
export function pairs(rows, size) {
  const valid = rows.filter(r => proceeds(r, size) !== null)
  const choices = []
  for (const a of valid) for (const b of valid) {
    if (a.cap > b.cap && a.cap <= b.cap * 1.25) {
      choices.push({a, b, difference: proceeds(b, size) - proceeds(a, size)})
    }
  }
  return choices.sort((x,y) => Math.abs(y.difference) - Math.abs(x.difference))
}
export const pair = (rows,size) => pairs(rows,size)[0]

export function validateIssue(issue) {
  const {rows,started,finished,marketPath,slot}=issue
  const start=Date.parse(started), end=Date.parse(finished)
  if (!Number.isSafeInteger(slot) || slot<1 || !Number.isFinite(start+end) ||
      end<start || end-start>300000 || !Array.isArray(rows) ||
      new Set(rows.map(r=>r.mint)).size!==rows.length ||
      new Set(rows.map(r=>r.id)).size!==rows.length ||
      marketPath!==`coins/markets?vs_currency=usd&ids=${rows.map(r=>r.id).join(',')}&precision=full`) {
    throw Error('Invalid issue header')
  }
  for(const row of rows) {
    if (!/^[a-z0-9-]+$/.test(row.id) || !/^[A-Z0-9]+$/.test(row.ticker) ||
        !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(row.mint) || !Number.isFinite(row.cap) ||
        row.cap<=0 || !(Math.abs(Date.parse(row.asOf)-start)<=900000)) throw Error('Invalid mark')
    for(const k of sizes) {
      const q=row.quotes[k], time=Date.parse(q.at)
      if (!(time>=start && time<=end) || q.amount!==units(k,row.price,row.decimals) ||
          (q.out!==null && (typeof q.out!=='string' || !/^[1-9]\d*$/.test(q.out) ||
            !Number.isSafeInteger(Number(q.out)) || !Array.isArray(q.venues)))) throw Error('Invalid quote')
    }
  }
  if(sizes.some(k=>pairs(rows,k).filter(p=>p.difference!==0).length<5)) throw Error('Insufficient matchups')
  return issue
}
