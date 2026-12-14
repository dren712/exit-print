import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {Resvg} from '@resvg/resvg-js'
import {normalizeSurvey, validateSurvey, proceeds} from '../site/model.js'

const origin = 'https://exit-print-long-tail.vercel.app'
const survey = normalizeSurvey(validateSurvey(JSON.parse(await readFile(new URL('../site/survey.json', import.meta.url), 'utf8'))))
const font = new URL('../site/inter-latin.ttf', import.meta.url)
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

export function coinResult(id) {
  const row = survey.rows.find(item => item.id === id)
  const value = row && proceeds(row, 10000)
  if (!row || value === null) return null
  return {ticker:row.ticker, percent:Math.round(value / 100)}
}

export default async function handler(req, res) {
  const url = new URL(req.url, origin)
  const id = url.searchParams.get('coin')
  const result = coinResult(id)
  if (!result) return res.writeHead(404).end('No recorded quote')
  const {ticker, percent} = result
  const q = new URLSearchParams({coin:id})
  const destination = '/?' + q
  const image = '/api/share?' + q + '&image=1'
  const title = `$10k of ${ticker} quoted ${percent}% of its mark`
  const description = 'Recorded Jupiter quote vs CoinGecko mark. Not an executed sale.'
  if (url.searchParams.get('image') === '1') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#151121"/>
    <g font-family="Inter" fill="#f2eff9"><text x="72" y="140" font-size="31" fill="#c8b5ff">EXIT PRINT · RECORDED SOLANA QUOTE</text>
    <text x="72" y="302" font-size="100" font-weight="700">${percent}% OF MARK</text>
    <text x="72" y="390" font-size="36">$10,000 position · ${esc(ticker)}</text>
    <text x="72" y="525" font-size="27" fill="#c8b5ff">Indicative Jupiter quote · Powered by CoinGecko API</text></g></svg>`
    const png = new Resvg(svg, {font:{loadSystemFonts:false, fontFiles:[fileURLToPath(font)]}}).render().asPng()
    return res.writeHead(200, {'content-type':'image/png', 'cache-control':'public, max-age=3600'}).end(png)
  }
  return res.writeHead(200, {'content-type':'text/html; charset=utf-8', 'cache-control':'public, max-age=3600'}).end(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)} · Exit Print</title>
    <meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${description}"><meta property="og:image" content="${esc(origin + image)}"><meta name="twitter:card" content="summary_large_image">
    <link rel="stylesheet" href="/style.css"><main><h1>${esc(title)}</h1><p>${description}</p><a href="${esc(destination)}">Open the survey evidence ↗</a></main></html>`)
}
