export const sizes = [100, 1000, 10000, 100000]

export function surveyLede(size, { decisive, reversals }) {
  const fmt = n => n.toLocaleString('en-US')
  const base = `At $${fmt(size)}, the smaller of two similar-cap Solana meme coins`
  if (!decisive) return `${base} had no decisive matchups.`
  const pct = Math.round(100 * reversals / decisive)
  return `${base} got the higher indicative quote in ${pct}% of decisive pairs (${fmt(reversals)} of ${fmt(decisive)}).`
}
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

const surveyCategoryPrefix =
  'coins/markets?vs_currency=usd&category=solana-meme-coins&order=market_cap_desc&per_page=250&precision=full&page='

export function validateSurvey(survey) {
  if (!survey || typeof survey !== 'object') throw Error('Invalid survey header')
  const {started, finished, slot, categoryPath, limit, rows} = survey
  const start = Date.parse(started), end = Date.parse(finished)
  if (!validTimestamp(started) || !validTimestamp(finished) ||
      !Number.isSafeInteger(slot) || slot < 1 ||
      !Number.isSafeInteger(limit) || limit < 10 ||
      !Number.isFinite(start + end) || end < start || end - start > 3600000 ||
      categoryPath !== surveyCategoryPrefix ||
      !Array.isArray(rows) || rows.length < 10 ||
      new Set(rows.map(r => r.id)).size !== rows.length ||
      new Set(rows.map(r => r.mint)).size !== rows.length) {
    throw Error('Invalid survey header')
  }
  let validCount = 0
  for (const row of rows) {
    const mint = decodeBase58(row.mint)
    if (typeof row.id !== 'string' || !/^[a-z0-9_-]+$/.test(row.id) ||
        typeof row.ticker !== 'string' || row.ticker.length === 0 ||
        !mint || mint.length !== 32 || row.mint === usdc ||
        row.mint === '11111111111111111111111111111111') {
      throw Error('Invalid survey mint')
    }
    if (row.skipped) {
      if (typeof row.skipped !== 'string' || !row.quotes || typeof row.quotes !== 'object') {
        throw Error('Invalid skipped row')
      }
      continue
    }
    validCount++
    if (!Number.isFinite(row.cap) || row.cap <= 0 ||
        !Number.isFinite(row.fdv) || row.fdv <= 0 ||
        !Number.isFinite(row.volume) || row.volume <= 0 ||
        !Number.isFinite(row.price) || row.price <= 0 ||
        !Number.isInteger(row.decimals) || row.decimals < 0 || row.decimals > 18 ||
        !validTimestamp(row.asOf) || Date.parse(row.asOf) > end ||
        !row.quotes || typeof row.quotes !== 'object') {
      throw Error('Invalid mark')
    }
    const asOfTime = Date.parse(row.asOf)
    for (const k of sizes) {
      const q = row.quotes[k]
      if (!q || typeof q !== 'object' || !validTimestamp(q.at)) throw Error('Invalid quote')
      const time = Date.parse(q.at)
      if (time < start || time > end || Math.abs(asOfTime - time) > 900000) throw Error('Invalid quote')
      if (q.amount === null) {
        if (q.out !== null || typeof q.why !== 'string' || q.why.length === 0) throw Error('Invalid quote')
        continue
      }
      // Allow up to 1.25x for up to 15-min mark drift across the 23-min survey pass.
      if (q.amount !== units(k, row.price, row.decimals) ||
          (q.out !== null && (typeof q.out !== 'string' || !/^[1-9]\d*$/.test(q.out) ||
            !Number.isSafeInteger(Number(q.out)) || Number(q.out) / 1e6 > 1.25 * k))) {
        throw Error('Invalid quote')
      }
    }
  }
  if (validCount < 10) throw Error('Insufficient valid rows')
  const validRows = rows.filter(r => !r.skipped)
  if (sizes.some(k => validRows.filter(r => r.quotes[k]?.out != null).length * 5 < validRows.length * 4)) {
    throw Error('Insufficient quotes')
  }
  if (stats(validRows, 100000).band.decisive < 5) throw Error('Insufficient matchups')
  return survey
}

export function normalizeSurvey(survey) {
  const valid = survey.rows.filter(r => !r.skipped && r.cap > 0 && r.fdv > 0 && r.volume > 0)
  return {
    ...survey,
    rows: valid,
    skippedRows: survey.rows.filter(r => r.skipped),
    totalRows: survey.rows.length,
  }
}

function averageRanks(values) {
  const ordered = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0])
  const ranks = Array(values.length)
  for (let i = 0; i < ordered.length;) {
    let j = i
    while (j + 1 < ordered.length && ordered[j + 1][0] === ordered[i][0]) j++
    const avg = (i + j) / 2
    for (let k = i; k <= j; k++) ranks[ordered[k][1]] = avg
    i = j + 1
  }
  return ranks
}

function pearson(x, y) {
  const n = x.length
  if (n < 2) return 0
  const mx = x.reduce((a, b) => a + b, 0) / n
  const my = y.reduce((a, b) => a + b, 0) / n
  let num = 0, dx2 = 0, dy2 = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my
    num += dx * dy
    dx2 += dx * dx
    dy2 += dy * dy
  }
  return dx2 && dy2 ? num / Math.sqrt(dx2 * dy2) : 0
}

export function spearman(x, y) {
  if (x.length !== y.length || x.length < 2) return 0
  return pearson(averageRanks(x), averageRanks(y))
}

export function surveySummary(rows, size) {
  const quoted = rows.filter(r => proceeds(r, size) !== null)
  const ratios = quoted.map(r => proceeds(r, size) / size)
  const sorted = ratios.slice().sort((a, b) => a - b)
  const medianRatio = sorted.length ? sorted[sorted.length >> 1] : null
  const below90 = ratios.filter(v => v < 0.9).length
  const below50 = ratios.filter(v => v < 0.5).length
  const correlations = {
    cap: spearman(quoted.map(r => r.cap), ratios),
    fdv: spearman(quoted.map(r => r.fdv), ratios),
    volume: spearman(quoted.map(r => r.volume), ratios),
    volCap: spearman(quoted.map(r => r.volume / r.cap), ratios),
  }
  return {
    n: quoted.length,
    medianRatio,
    below90,
    below50,
    correlations,
    band: stats(rows, size).band,
  }
}
