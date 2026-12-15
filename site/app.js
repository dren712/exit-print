import {
  sizes, pairs, proceeds, stats, orderURL,
  validateIssue, validateSurvey, normalizeSurvey, surveyLede, surveySummary
} from './model.js'
import {verifySurveyRow} from './survey-registry.js'

const $ = s => document.querySelector(s)
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt = (n, digits=0) => n.toLocaleString('en-US', {maximumFractionDigits:digits, minimumFractionDigits:digits})
const money = n => '$' + fmt(n)
const cap = r => r.cap >= 1e6 ? '$' + fmt(r.cap / 1e6, 2) + 'M' : '$' + fmt(r.cap / 1e3, 0) + 'k'
const date = time => new Date(time).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
const delta = n => Math.abs(n) < 0.01 ? '<0.01%' : (n > 0 ? '+' : '') + fmt(n, 2) + '%'
const mintLink = mint => `<span class="mint-link"><a href="https://explorer.solana.com/address/${esc(mint)}" title="${esc(mint)}" aria-label="View mint on Solana Explorer">${esc(mint.slice(0, 4))}…${esc(mint.slice(-4))}</a><button type="button" data-copy-mint="${esc(mint)}" aria-label="Copy Solana mint address">Copy</button></span><span class="copy-status" role="status"></span>`

async function fetchVerified(url, validator) {
  const response = await fetch(url, {signal: AbortSignal.timeout(10000)})
  if (!response.ok) throw Error('Fetch failed')
  const bytes = await response.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const fingerprint = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  const data = validator(JSON.parse(new TextDecoder().decode(bytes)))
  return {data, fingerprint}
}

const state = {
  view: new URLSearchParams(location.search).get('view') === 'issue' ? 'issue' : 'survey',
  survey: null,
  issue: null,
}

async function boot() {
  let pending = 'survey'
  try {
    const {data, fingerprint} = await fetchVerified('survey.json', validateSurvey)
    state.survey = {norm: normalizeSurvey(data), raw: data, fingerprint}
    if (state.view === 'issue') {
      pending = 'issue'
      await ensureIssue()
    }
    renderApp()
  } catch {
    showRefusal(pending)
  }
}

async function ensureIssue() {
  if (state.issue) return state.issue
  const {data, fingerprint} = await fetchVerified('issue.json', validateIssue)
  state.issue = {data, fingerprint}
  return state.issue
}

function showRefusal(kind) {
  $('.data').hidden = true
  $('#how').disabled = true
  $('#sizes').innerHTML = ''
  $('#lede').textContent = `We couldn’t verify the recorded ${kind}. No results are shown.`
  $('#ticket').innerHTML = `<h3>${kind === 'survey' ? 'Survey' : 'Issue'} unavailable</h3><div class="end"><button id="retry-load">Try again</button></div>`
  $('#retry-load').onclick = () => location.reload()
}

function modal(html) {
  $('#content').innerHTML = html
  $('#content h3').id = 'detail-title'
  const copy = $('#content [data-copy-mint]')
  if (copy) copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.copyMint)
      copy.textContent = 'Copied'
      $('#content .copy-status').textContent = 'Mint address copied.'
    } catch {
      $('#content .copy-status').textContent = 'Copy blocked. Open the mint in Solana Explorer to copy it.'
    }
  }
  $('dialog').showModal()
}

function renderApp() {
  const isSurvey = state.view === 'survey'
  $('#tab-survey').setAttribute('aria-pressed', String(isSurvey))
  $('#tab-issue').setAttribute('aria-pressed', String(!isSurvey))
  $('#tab-survey').onclick = () => {
    if (state.view === 'survey') return
    state.view = 'survey'
    history.replaceState(null, '', '?view=survey')
    renderApp()
  }
  $('#tab-issue').onclick = async () => {
    if (state.view === 'issue') return
    state.view = 'issue'
    history.replaceState(null, '', '?view=issue')
    try {
      await ensureIssue()
      renderApp()
    } catch {
      showRefusal('issue')
    }
  }
  if (isSurvey) renderSurvey(state.survey.norm, state.survey.fingerprint)
  else renderIssue(state.issue.data, state.issue.fingerprint)
}

function renderSurvey(survey, fingerprint) {
  const {rows, skippedRows, totalRows, started, finished, slot} = survey
  const summaries = Object.fromEntries(sizes.map(k => [k, surveySummary(rows, k)]))
  const decks = Object.fromEntries(sizes.map(k => [k, pairs(rows, k).filter(p => p.decisive)]))
  const params = new URLSearchParams(location.search)
  let size = sizes.includes(+params.get('size')) ? +params.get('size') : 10000
  let currentPair = null
  let round = 0
  let score = 0
  let choice = null

  const key = p => p.a.id + '_' + p.b.id
  function pickRandomPair(k) {
    const list = decks[k]
    if (!list.length) return null
    if (round === 0 && params.has('pair')) {
      const found = list.find(p => key(p) === params.get('pair'))
      if (found) return found
      $('#notice').hidden = false
      $('#notice').textContent = 'That matchup is unavailable. Drawing a random decisive pair instead.'
    }
    return list[Math.floor(Math.random() * list.length)]
  }

  $('.data').hidden = false
  $('#survey-panels').hidden = false
  $('#issue-panels').hidden = true
  $('#how').disabled = false
  $('#kicker').textContent = `300-coin Solana meme survey · ${date(started).slice(0, 10)}`
  $('#headline').textContent = 'Same market cap, coin-toss exit.'
  $('#period').textContent = `Recorded ${date(started)} to ${date(finished)}.`
  $('#evidence-kicker').textContent = 'Survey evidence'
  $('#download-link').href = 'survey.json'
  $('#download-link').textContent = 'Download survey ↓'
  $('#fingerprint-label').textContent = 'Survey fingerprint (SHA-256 of fetched survey.json bytes):'
  $('#fingerprint').textContent = fingerprint

  $('#how').onclick = () => modal(`<h3>How this survey works</h3>
    <p>We pulled the top ${totalRows} CoinGecko <code>solana-meme-coins</code> by market cap on ${date(started).slice(0, 10)} (finalized slot <a href="https://explorer.solana.com/block/${slot}">${slot}</a>). ${skippedRows.length} rows were skipped because their CoinGecko mark was older than 15 minutes, leaving ${rows.length} valid tokens.</p>
    <p>For each valid token and four nominal sizes ($100, $1k, $10k, $100k), we converted the USD amount at the CoinGecko mark and requested an indicative Jupiter ExactIn USDC quote without a wallet or transaction.</p>
    <p>Pairs require a 1%–25% market cap gap and are decisive only when the quote difference is at least 0.5% of position size. Pairs reuse tokens and are not independent.</p>
    <p>Survey fingerprint (SHA-256): <code>${fingerprint}</code></p>`)

  function coinModal(r) {
    const out = proceeds(r, 10000)
    const share = '/api/share?' + new URLSearchParams({coin:r.id})
    modal(`<h3>${esc(r.ticker)} · ${cap(r)} cap</h3><dl>
      <dt>CoinGecko mark · ${date(r.asOf)}</dt><dd><a href="https://www.coingecko.com/en/coins/${esc(r.id)}">$${r.price} · ${money(r.cap)} cap · ${money(r.fdv)} FDV · ${money(r.volume)} 24h vol</a></dd>
      <dt>Solana mint · ${r.decimals} decimals</dt><dd>${mintLink(r.mint)}</dd>
      ${sizes.map(k => {
        const q = r.quotes[k]
        const outVal = proceeds(r, k)
        return `<dt>${money(k)} Jupiter ExactIn · ${date(q.at)}</dt><dd>${outVal === null ? esc(q.why || 'No route') : `${fmt(outVal, 2)} USDC (${fmt(100 * outVal / k, 1)}% of mark)`}</dd>`
      }).join('')}
      </dl>
      <p>Indicative quotes only; no transaction was sent.</p>
      ${out === null ? '' : `<p><strong>$10k of ${esc(r.ticker)} quoted ${fmt(out / 100)}% of its mark.</strong></p><a href="${esc(share)}" target="_blank" rel="noopener">Open share card ↗</a>`}
      <section class="row-proof" aria-labelledby="row-proof-title">
        <h4 id="row-proof-title">Snapshot proof <span>Devnet lookup</span></h4>
        <p>This reads the registry on devnet, not mainnet. The survey and Merkle proof are checked in your browser.</p>
        <button type="button" id="verify-survey-row">Verify this row on Solana</button>
        <p role="status" id="verify-survey-status"></p>
      </section>`)
    const verify = $('#verify-survey-row')
    const status = $('#verify-survey-status')
    verify.onclick = async () => {
      verify.disabled = true
      status.textContent = 'Reading the finalized snapshot on Solana devnet…'
      try {
        const matches = await verifySurveyRow(state.survey.raw, r.mint)
        status.textContent = matches
          ? 'Row matches the published Solana devnet snapshot.'
          : 'Row does not match the published snapshot.'
      } catch {
        status.textContent = 'Solana devnet snapshot unavailable. Row not verified.'
      } finally {
        verify.disabled = false
      }
    }
  }

  function renderCard() {
    if (!currentPair) currentPair = pickRandomPair(size)
    const p = currentPair
    const out = r => proceeds(r, size)
    const best = p.difference > 0 ? p.b : p.a
    const answers = Math.random() < 0.5 && !choice ? [p.b, p.a] : (choice ? [p.a, p.b] : [p.a, p.b])
    if (!p._order) p._order = Math.random() < 0.5 ? [p.a, p.b] : [p.b, p.a]
    const shown = p._order
    const done = choice !== null
    const gap = fmt(Math.abs(p.difference), 2)
    $('#ticket').innerHTML = `<div class="score mono"><span>Random pair #${round + 1} · ${money(size)}</span><span>${score} / ${round + (done ? 1 : 0)} correct</span></div>
      <h3>${done ? `${choice === best ? 'Correct.' : 'Not this time.'} ${esc(best.ticker)} quoted ${gap} more USDC.` : 'Which similar-cap coin quoted more USDC?'}</h3>
      <div class="choices">${shown.map((r, i) => {
        const name = `<b>${esc(r.ticker)}</b><small>${cap(r)} cap</small>`
        return done
          ? `<div class="${r === best ? 'winner' : ''}">${name}<strong>${fmt(out(r), 2)}</strong><small>USDC ${choice === r ? '· Your pick' : ''}</small></div>`
          : `<button data-answer="${i}">${name}<span class="pick">Pick ${esc(r.ticker)} →</span></button>`
      }).join('')}</div>
      <div class="end">${done
        ? `<button id="share">Copy pair</button><button id="receipt">Evidence</button><button id="next">Next random pair →</button>`
        : `<span>${decks[size].length.toLocaleString('en-US')} decisive band pairs</span><span>Cap gap ${fmt((p.a.cap / p.b.cap - 1) * 100, 1)}%</span>`}</div>`
    if (!done) {
      document.querySelectorAll('[data-answer]').forEach(btn => btn.onclick = () => {
        choice = shown[btn.dataset.answer]
        if (choice === best) score++
        renderCard()
        $('#next').focus({preventScroll: true})
      })
      return
    }
    $('#receipt').onclick = () => modal(`<h3>${esc(p.a.ticker)} vs ${esc(p.b.ticker)}</h3>
      <p>Market caps: ${esc(p.a.ticker)} ${cap(p.a)} vs ${esc(p.b.ticker)} ${cap(p.b)} (${fmt((p.a.cap / p.b.cap - 1) * 100, 1)}% gap). Indicative Jupiter quotes; no transaction.</p>
      <table><thead><tr><th>Position</th><th>${esc(p.a.ticker)}</th><th>${esc(p.b.ticker)}</th></tr></thead>
      <tbody>${sizes.map(k => `<tr><td>${money(k)}</td>${[p.a, p.b].map(r => `<td>${proceeds(r, k) === null ? '—' : fmt(proceeds(r, k), 2)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p>Survey fingerprint (SHA-256): <code>${fingerprint}</code></p>`)
    $('#share').onclick = async () => {
      const link = new URL(location.href)
      link.search = new URLSearchParams({view:'survey', size, pair:key(p)})
      const btn = $('#share')
      try { await navigator.clipboard.writeText(link.href); btn.textContent = 'Copied!' }
      catch { if (btn.isConnected) window.prompt('Copy this pair link:', link.href) }
    }
    $('#next').onclick = () => {
      choice = null
      round++
      currentPair = pickRandomPair(size)
      renderCard()
      $('[data-answer]').focus({preventScroll: true})
    }
  }

  function renderSpearman() {
    const fields = [
      ['Market cap', s => s.correlations.cap],
      ['FDV', s => s.correlations.fdv],
      ['24h volume', s => s.correlations.volume],
      ['Volume / cap', s => s.correlations.volCap],
    ]
    const tbody = $('#spearman-table tbody')
    tbody.innerHTML = fields.map(([label, getter]) =>
      `<tr><td>${label}</td>${sizes.map(k => `<td>${getter(summaries[k]).toFixed(3)}</td>`).join('')}</tr>`
    ).join('') + `<tr class="band-row"><td>Band: smaller cap higher</td>${sizes.map(k => {
      const b = summaries[k].band
      return `<td>${fmt(100 * b.reversals / b.decisive, 1)}% (${fmt(b.reversals)}/${fmt(b.decisive)})</td>`
    }).join('')}</tr>`
  }

  function renderScatter() {
    const pts = rows
      .map(r => ({r, out: proceeds(r, 10000)}))
      .filter(d => d.out !== null)
      .map(d => ({r: d.r, ratio: d.out / 10000, logCap: Math.log10(d.r.cap)}))
    const W = 760, H = 300, padL = 52, padR = 18, padT = 18, padB = 38
    const minX = Math.floor(Math.min(...pts.map(p => p.logCap)) * 2) / 2
    const maxX = Math.ceil(Math.max(...pts.map(p => p.logCap)) * 2) / 2
    const maxY = 1.15
    const xPos = x => padL + ((x - minX) / (maxX - minX)) * (W - padL - padR)
    const yPos = y => H - padB - (Math.min(maxY, Math.max(0, y)) / maxY) * (H - padT - padB)
    const med10k = summaries[10000].medianRatio
    const xTicks = [5, 6, 7, 8].filter(v => v >= minX && v <= maxX)
    const yTicks = [0, 0.25, 0.5, 0.75, 1.0]
    $('#scatter-wrap').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter plot of market cap versus $10,000 quote ratio">
      ${yTicks.map(t => `<line x1="${padL}" x2="${W - padR}" y1="${yPos(t)}" y2="${yPos(t)}" stroke="#e3e5dc"/>
        <text x="${padL - 8}" y="${yPos(t) + 4}" text-anchor="end" font-size="11" fill="#525e58" font-family="Courier New, monospace">${Math.round(t * 100)}%</text>`).join('')}
      ${xTicks.map(t => `<line x1="${xPos(t)}" x2="${xPos(t)}" y1="${padT}" y2="${H - padB}" stroke="#eef0e8"/>
        <text x="${xPos(t)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="#525e58" font-family="Courier New, monospace">${t === 5 ? '$100k' : t === 6 ? '$1M' : t === 7 ? '$10M' : '$100M'}</text>`).join('')}
      <line x1="${padL}" x2="${W - padR}" y1="${yPos(0.9)}" y2="${yPos(0.9)}" stroke="#a4361b" stroke-dasharray="4 4"/>
      <text x="${W - padR}" y="${yPos(0.9) - 5}" text-anchor="end" font-size="11" fill="#a4361b" font-family="Courier New, monospace">90% mark</text>
      <line x1="${padL}" x2="${W - padR}" y1="${yPos(med10k)}" y2="${yPos(med10k)}" stroke="#15221e" stroke-dasharray="3 3"/>
      <text x="${padL + 6}" y="${yPos(med10k) + 13}" font-size="11" fill="#15221e" font-family="Courier New, monospace">median ${(med10k * 100).toFixed(1)}%</text>
      ${pts.map((p, idx) => `<circle cx="${xPos(p.logCap).toFixed(1)}" cy="${yPos(p.ratio).toFixed(1)}" r="4.2" tabindex="0" data-pt="${idx}"><title>${esc(p.r.ticker)} · ${cap(p.r)} · ${(p.ratio * 100).toFixed(1)}%</title></circle>`).join('')}
    </svg>`
    document.querySelectorAll('#scatter-wrap circle').forEach(el => {
      const p = pts[el.dataset.pt]
      const show = () => { $('#scatter-readout').textContent = `${p.r.ticker} · ${cap(p.r)} cap · ${(p.ratio * 100).toFixed(1)}% of mark` }
      el.onmouseenter = show
      el.onfocus = show
      el.onclick = () => coinModal(p.r)
    })
  }

  function renderCaveats() {
    const reasons = [...new Set(skippedRows.map(r => r.skipped))].join('; ')
    $('#caveats-list').innerHTML = `
      <li><strong>Indicative quotes only, not sales:</strong> Jupiter ExactIn quotes are unexecuted routes without a wallet or transaction. Execution slippage, priority fees, and USDC depegs are not modeled.</li>
      <li><strong>One 23-minute pass:</strong> Captured ${date(started)} to ${date(finished)} at finalized Solana slot ${slot}. Marks and liquidity move continuously.</li>
      <li><strong>Skipped rows:</strong> ${skippedRows.length} of ${totalRows} coins were excluded (${esc(reasons)}).</li>
      <li><strong>Overlapping pairs:</strong> Band pairs reuse tokens within a 1%–25% cap window, so pairs are not statistically independent.</li>`
  }

  function draw() {
    const s = summaries[size]
    const b = s.band
    $('#headline').textContent = b.decisive ? `Similar market cap? A ${Math.round(100 * b.reversals / b.decisive)}% coin toss.` : 'Similar market cap, uncertain exit.'
    $('#lede').textContent = surveyLede(size, b)
    $('#sizes').innerHTML = sizes.map(k => `<button aria-pressed="${k === size}">${money(k)}</button>`).join('')
    $('#finding').textContent = `At ${money(size)}, the median coin quoted ${fmt(s.medianRatio * 100, 1)}% of its CoinGecko mark`
    $('#context').textContent = `${s.below90} of ${s.n} quoted coins lost more than 10% vs mark at ${money(size)} (${s.below50} lost >50%). Across the ${rows.length} valid coins, ${fmt(b.pairs)} pairs fell inside the 1%–25% cap band.`
    $('#counts').innerHTML = sizes.map(k => {
      const sk = summaries[k]
      const medPct = sk.medianRatio * 100
      return `<button aria-pressed="${k === size}"><span>${money(k)} median</span><b>${fmt(medPct, 1)}%</b><span>${sk.below90} / ${sk.n} below 90% · ${fmt(100 * sk.band.reversals / sk.band.decisive, 1)}% coin-toss</span><div class="bar"><div style="width:${Math.min(100, medPct)}%"></div></div></button>`
    }).join('')
    for (const selector of ['#counts', '#sizes']) {
      document.querySelectorAll(selector + ' button').forEach((btn, i) => btn.onclick = () => {
        if (size === sizes[i]) return
        size = sizes[i]
        choice = null
        currentPair = null
        $('#notice').hidden = true
        history.replaceState(null, '', '?view=survey&size=' + size)
        draw()
        document.querySelectorAll(selector + ' button')[i].focus({preventScroll: true})
      })
    }
    renderCard()
  }

  renderSpearman()
  renderScatter()
  renderCaveats()
  draw()
  const selectedCoin = rows.find(row => row.id === params.get('coin'))
  if (selectedCoin) coinModal(selectedCoin)
}

function renderIssue(issue, fingerprint) {
  const {rows, started, finished} = issue
  const matchups = Object.fromEntries(sizes.map(k => [k, pairs(rows, k)]))
  const deck = Object.fromEntries(sizes.map(k => [k, matchups[k].filter(p => p.decisive)]))
  const out = (r, k = size) => proceeds(r, k)
  let size = 100000, index = 0, byCap = true, choice = null, score = 0
  const params = new URLSearchParams(location.search)
  if (sizes.includes(+params.get('size'))) size = +params.get('size')
  const key = p => p.a.id + '_' + p.b.id
  const rounds = () => Math.min(5, deck[size].length)

  $('.data').hidden = false
  $('#survey-panels').hidden = true
  $('#issue-panels').hidden = false
  $('#how').disabled = false
  $('#kicker').textContent = `First issue · 19 hand-picked tokens`
  $('#headline').textContent = 'Would you bet on the bigger coin?'
  $('#period').textContent = `Recorded ${date(started)} to ${date(finished)}.`
  $('#evidence-kicker').textContent = 'The evidence'
  $('#download-link').href = 'issue.json'
  $('#download-link').textContent = 'Download issue ↓'
  $('#fingerprint-label').textContent = 'Issue fingerprint (SHA-256 of fetched issue.json bytes):'
  $('#fingerprint').textContent = fingerprint

  $('#how').onclick = () => modal(`<h3>How this issue works</h3>
    <p>This is a hand-picked convenience sample of ${rows.length} well-known meme tokens, not a long-tail sample. It is one ~95-second snapshot at finalized slot <a href="https://explorer.solana.com/block/${issue.slot}">${issue.slot}</a>.</p>
    <p>We divide each USD position by the CoinGecko mark, round down to atomic units and request a Jupiter exact-input USDC quote without a wallet or transaction.</p>
    <p>Issue fingerprint (SHA-256): <code>${fingerprint}</code></p>`)

  function evidence(r) {
    const q = r.quotes[size]
    modal(`<h3>${esc(r.ticker)} / ${money(size)}</h3><dl>
      <dt>CoinGecko mark · ${date(r.asOf)}</dt><dd><a href="https://www.coingecko.com/en/coins/${esc(r.id)}">$${r.price} · ${money(r.cap)} cap</a></dd>
      <dt>Verified Solana mint · ${r.decimals} decimals</dt><dd>${mintLink(r.mint)}</dd>
      <dt>Jupiter ExactIn · ${date(q.at)}</dt><dd>${q.amount} atomic units → ${q.out ? fmt(out(r), 6) + ' USDC' : 'unavailable'}</dd>
      <dt>Venues</dt><dd id="venues"></dd></dl>
      <a href="${orderURL(r.mint, q.amount)}">Request this recorded token amount again ↗</a>`)
    $('#venues').textContent = q.venues?.join(' / ') || 'Not reported'
  }

  function card() {
    const summary = stats(rows, size).band
    if (summary.decisive < 5) {
      const close = summary.pairs - summary.decisive
      $('#ticket').innerHTML = `<div class="score mono"><span>${money(size)} position</span><span>${summary.decisive} decisive matchups</span></div>
        <h3>Too close to call</h3>
        <p>At ${money(size)}, ${close} of ${summary.pairs} matchups were within 0.5% — Jupiter’s quotes can’t separate these coins at this size.</p>
        <div class="end"><span>Try another position size</span><button id="receipt">Evidence</button></div>`
      $('#receipt').onclick = () => modal(`<h3>Recorded quote evidence</h3><p>Open a token row below for its mark, timestamp, raw amount and venues.</p><p>Issue fingerprint (SHA-256): <code>${fingerprint}</code></p>`)
      return
    }
    const p = deck[size][index]
    const best = p.difference > 0 ? p.b : p.a
    const answers = (index % 2 ? [p.b, p.a] : [p.a, p.b])
    const done = choice !== null
    const last = index === rounds() - 1
    const gap = fmt(Math.abs(p.difference), 2)
    $('#ticket').innerHTML = `<div class="score mono"><span>Round ${index + 1} / ${rounds()}</span><span>${score} correct</span></div>
      <h3>${done ? `${choice === best ? 'Correct.' : 'Not this time.'} Jupiter quoted ${esc(best.ticker)} ${gap} more USDC.` : 'Which token did Jupiter quote more USDC for?'}</h3>
      <div class="choices">${answers.map((r, i) => {
        const name = `<b>${esc(r.ticker)}</b><small>${cap(r)} cap</small>`
        return done
          ? `<div class="${r === best ? 'winner' : ''}">${name}<strong>${fmt(out(r), 2)}</strong><small>USDC ${choice === r ? '· Your pick' : ''}</small></div>`
          : `<button data-answer="${i}">${name}<span class="pick">Pick ${esc(r.ticker)} →</span></button>`
      }).join('')}</div>
      <div class="end">${done ? `<button id="share">Copy challenge</button><button id="receipt">Evidence</button><button id="next">${last ? 'Play again' : 'Next pair'} →</button>` : `<span>${money(size)} indicative quote</span><span>Cap gap ${fmt((p.a.cap / p.b.cap - 1) * 100, 1)}%</span>`}</div>`
    if (!done) {
      document.querySelectorAll('[data-answer]').forEach(btn => btn.onclick = () => {
        choice = answers[btn.dataset.answer]
        if (choice === best) score++
        card()
        $('#next').focus({preventScroll: true})
      })
      return
    }
    $('#receipt').onclick = () => modal(`<h3>${esc(p.a.ticker)} vs ${esc(p.b.ticker)}</h3><p>Same nominal position, four sizes. Indicative USDC quotes from Jupiter; no transaction.</p>
      <table><thead><tr><th>Position</th><th>${esc(p.a.ticker)}</th><th>${esc(p.b.ticker)}</th></tr></thead>
      <tbody>${sizes.map(k => `<tr><td>${money(k)}</td>${[p.a, p.b].map(r => `<td>${out(r, k) === null ? '—' : fmt(out(r, k), 2)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p>Issue fingerprint (SHA-256): <code>${fingerprint}</code></p>`)
    $('#share').onclick = async () => {
      const link = new URL(location.href)
      link.search = new URLSearchParams({view:'issue', pair:key(p), size})
      const btn = $('#share')
      try { await navigator.clipboard.writeText(link.href); btn.textContent = 'Copied!' }
      catch { if (btn.isConnected) window.prompt('Copy this challenge link:', link.href) }
    }
    $('#next').onclick = () => { choice = null; index = last ? 0 : index + 1; if (last) score = 0; card(); $('[data-answer]').focus({preventScroll: true}) }
  }

  function table() {
    $('#sort').textContent = byCap ? 'Sort by quote ↓' : 'Sort by cap ↓'
    const ordered = rows.slice().sort((a, b) => {
      if (byCap) return b.cap - a.cap
      const left = out(a), right = out(b)
      if (left === null) return right === null ? 0 : 1
      if (right === null) return -1
      return right - left
    })
    $('#issue-table tbody').innerHTML = ordered.map(r => {
      const amount = out(r)
      const change = amount === null ? null : 100 * (amount / size - 1)
      return `<tr><td><button>${esc(r.ticker)}</button></td><td>${cap(r)}</td>
      <td class="wide">${amount === null ? '' : `<div class="bar"><div style="width:${Math.min(100, 100 * amount / size)}%"></div></div>`}</td>
      <td class="${amount === null ? 'no-route' : ''}">${amount === null ? 'No route' : fmt(amount, 2)}</td><td class="${change === null ? '' : Math.abs(change) < 0.01 ? 'neutral' : change < 0 ? 'loss' : ''}">${change === null ? '—' : delta(change)}</td><td>↗</td></tr>`
    }).join('')
    document.querySelectorAll('#issue-table tbody tr').forEach((tr, i) => tr.onclick = () => evidence(ordered[i]))
  }

  function draw() {
    $('#lede').textContent = `Two Solana tokens. Similar market caps. Guess which received the higher indicative Jupiter quote for a ${money(size)} position. Recorded ${date(started).slice(0, 10)} · no transaction.`
    $('#sizes').innerHTML = sizes.map(k => `<button aria-pressed="${k === size}">${money(k)}</button>`).join('')
    const current = stats(rows, size)
    $('#finding').textContent = current.band.decisive < 5
      ? `Too close to call at ${money(size)}.`
      : `Smaller coin quoted more in ${current.band.reversals} of ${current.band.decisive} decisive matchups (within 25% of each other) · ${current.all.reversals} of ${current.all.decisive} across all ${rows.length} tokens`
    $('#context').textContent = `Only gaps of at least 0.5% of position size count as decisive. The band includes pairs with cap gaps from 1% to 25%; the all-token count has no 25% upper cap.`
    $('#counts').innerHTML = sizes.map(k => {
      const s = stats(rows, k).band
      const percent = s.decisive ? 100 * s.reversals / s.decisive : 0
      return `<button aria-pressed="${k === size}"><span>${money(k)} position</span><b>${s.decisive < 5 ? 'Too close' : fmt(percent, 1) + '%'}</b><span>${s.reversals} / ${s.decisive} decisive · ${s.pairs} pairs</span><div class="bar"><div style="width:${percent}%"></div></div></button>`
    }).join('')
    for (const selector of ['#counts', '#sizes']) document.querySelectorAll(selector + ' button').forEach((btn, i) => btn.onclick = () => {
      if (size === sizes[i]) return
      size = sizes[i]; score = index = 0; choice = null
      $('#notice').hidden = true
      history.replaceState(null, '', '?view=issue&size=' + size)
      draw()
      document.querySelectorAll(selector + ' button')[i].focus({preventScroll: true})
    })
    table()
    card()
  }

  $('#sort').onclick = () => { byCap = !byCap; table() }
  draw()
}

boot()
