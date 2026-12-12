import {sizes, pairs, proceeds, stats, orderURL, validateIssue} from './model.js'

const $ = s => document.querySelector(s)
const fmt = (n,digits=0) => n.toLocaleString('en-US',{maximumFractionDigits:digits, minimumFractionDigits:digits})
const money = n => '$'+fmt(n)
const cap = r => '$'+fmt(r.cap/1e6,2)+'M'
const date = time => new Date(time).toISOString().slice(0,19).replace('T',' ')+' UTC'
const delta = n => Math.abs(n)<0.01?'<0.01%':(n>0?'+':'')+fmt(n,2)+'%'
async function load() {
  try {
    const response = await fetch('issue.json',{signal:AbortSignal.timeout(10000)})
    if(!response.ok) throw Error()
    const bytes=await response.arrayBuffer()
    const digest=await crypto.subtle.digest('SHA-256',bytes)
    const fingerprint=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
    render(validateIssue(JSON.parse(new TextDecoder().decode(bytes))),fingerprint)
  } catch {
    $('#lede').textContent='We couldn’t verify the recorded quotes. No results are shown.'
    $('#ticket').innerHTML='<h3>Issue unavailable</h3><div class="end"><button>Try again</button></div>'
    $('#ticket button').onclick=()=>location.reload()
  }
}
load()
function render(issue,fingerprint) {
const {rows,started,finished} = issue
const matchups = Object.fromEntries(sizes.map(k=>[k,pairs(rows,k)]))
const deck = Object.fromEntries(sizes.map(k=>[k,matchups[k].filter(p=>p.decisive)]))
const out = (r,k=size) => proceeds(r,k)
let size=100000, index=0, byCap=true, choice=null, score=0
const params=new URLSearchParams(location.search)
if(sizes.includes(+params.get('size'))) size=+params.get('size')
const key = p => p.a.id+'_'+p.b.id
const sameIssue=!params.has('issue')||params.get('issue')===started
const requested=sameIssue?deck[size].findIndex(p=>key(p)===params.get('pair')):-1
if(params.has('pair') && requested<0){
  $('#notice').hidden=false
  $('#notice').textContent='That matchup is unavailable. Showing this issue’s first pair instead.'
}
if(requested>0) [deck[size][0],deck[size][requested]]=[deck[size][requested],deck[size][0]]
const rounds = () => Math.min(5,deck[size].length)

$('.data').hidden=false
$('#how').disabled=false
$('#issue').textContent='Recorded / '+date(started).slice(0,10)
$('#period').textContent=`Recorded ${date(started)} to ${date(finished)}.`
$('#fingerprint').textContent=fingerprint
function modal(html) {
  $('#content').innerHTML=html
  $('#content h3').id='detail-title'
  $('dialog').showModal()
}
$('#how').onclick=()=>modal(`<h3>How this issue works</h3>
  <p>This is a hand-picked convenience sample of ${rows.length} well-known meme tokens, not a long-tail sample. It is one ~95-second snapshot, not a repeated study. CoinGecko’s <a href="https://api.coingecko.com/api/v3/coins/list?include_platform=true">coin list</a> maps IDs to mints. Solana RPC checked initialized mints and decimals at finalized slot <a href="https://explorer.solana.com/block/${issue.slot}">${issue.slot}</a>.</p>
  <p>We divide each USD position by the <a href="https://api.coingecko.com/api/v3/${issue.marketPath}">CoinGecko mark</a>, round down to atomic units and request a Jupiter exact-input USDC quote. These are indicative quotes requested without a wallet or taker; no transaction was signed or sent. Jupiter’s 10 bps fee is included in the quoted output. Network costs, execution slippage and USDC depegs are not modeled.</p>
  <p>We form pairs when the larger cap is at least 1% and at most 25% above the smaller cap. A pair is decisive only when its absolute quote difference is at least 0.5% of the position. A reversal means the smaller token quoted more USDC. The challenge highlights up to five widest decisive gaps, not a random sample. A shared pair plays first.</p>
  <p>Pairs reuse tokens, are not independent and do not represent all of Solana. Quotes were taken sequentially from ${date(started)} to ${date(finished)}. Marks and routes can change between observations. Links re-query current APIs using the recorded token amount, so today’s USD size can differ. Download the issue to audit the captured data.</p>
  <p>Issue fingerprint (SHA-256 of fetched issue.json bytes): <code>${fingerprint}</code></p>`)

function evidence(r){
  const q=r.quotes[size]
  modal(`<h3>${r.ticker} / ${money(size)}</h3><dl>
    <dt>CoinGecko mark · ${date(r.asOf)}</dt><dd><a href="https://www.coingecko.com/en/coins/${r.id}">$${r.price} · ${money(r.cap)} cap</a></dd>
    <dt>Verified Solana mint · ${r.decimals} decimals</dt><dd><a href="https://explorer.solana.com/address/${r.mint}">${r.mint}</a></dd>
    <dt>Jupiter ExactIn · ${date(q.at)}</dt><dd>${q.amount} atomic units → ${q.out ? fmt(out(r),6)+' USDC':'unavailable'}</dd>
    <dt>Venues</dt><dd id="venues"></dd></dl>
    <a href="${orderURL(r.mint,q.amount)}">Request this recorded token amount again ↗</a>
    <p>The amount comes from the recorded mark; today’s USD size may differ. This is an indicative quote, not a transaction.</p>`)
  $('#venues').textContent=q.venues?.join(' / ') || 'Not reported'
}
function card(){
  const summary=stats(rows,size).band
  if(summary.decisive<5){
    const close=summary.pairs-summary.decisive
    $('#ticket').innerHTML=`<div class="score mono"><span>${money(size)} position</span><span>${summary.decisive} decisive matchups</span></div>
      <h3>Too close to call</h3>
      <p>At ${money(size)}, ${close} of ${summary.pairs} matchups were within 0.5% — Jupiter’s quotes can’t separate these coins at this size.</p>
      <div class="end"><span>Try another position size</span><button id="receipt">Evidence</button></div>`
    $('#receipt').onclick=()=>modal(`<h3>Recorded quote evidence</h3><p>Open a token row below for its mark, timestamp, raw amount and venues.</p><p>Issue fingerprint (SHA-256): <code>${fingerprint}</code></p>`)
    return
  }
  const p=deck[size][index]
  const best=p.difference>0?p.b:p.a
  const answers=(index%2?[p.b,p.a]:[p.a,p.b])
  const done=choice!==null
  const last=index===rounds()-1
  const gap=fmt(Math.abs(p.difference),2)
  $('#ticket').innerHTML=`<div class="score mono"><span>Round ${index+1} / ${rounds()}</span><span>${score} correct</span></div>
    <h3>${done?`${choice===best?'Correct.':'Not this time.'} Jupiter quoted ${best.ticker} ${gap} more USDC.`:'Which token did Jupiter quote more USDC for?'}</h3>
    <div class="choices">${answers.map((r,i)=>{
      const name=`<b>${r.ticker}</b><small>${cap(r)} cap</small>`
      return done?`<div class="${r===best?'winner':''}">${name}<strong>${fmt(out(r),2)}</strong><small>USDC ${choice===r?'· Your pick':''}</small></div>`:
        `<button data-answer="${i}">${name}<span class="pick">Pick ${r.ticker} →</span></button>`
    }).join('')}</div>
    <div class="end">${done?`<button id="share">Copy challenge</button><button id="receipt">Evidence</button><button id="next">${last?'Play again':'Next pair'} →</button>`:`<span>${money(size)} indicative quote</span><span>Cap gap ${fmt((p.a.cap/p.b.cap-1)*100,1)}%</span>`}</div>`
  if(!done){
    document.querySelectorAll('[data-answer]').forEach(btn=>btn.onclick=()=>{
      choice=answers[btn.dataset.answer]
      if(choice===best)score++
      card()
      $('#next').focus({preventScroll:true})
    })
    return
  }
  $('#receipt').onclick=()=>modal(`<h3>${p.a.ticker} vs ${p.b.ticker}</h3><p>Same nominal position, four sizes. Indicative USDC quotes from Jupiter; no transaction.</p>
    <table><thead><tr><th>Position</th><th>${p.a.ticker}</th><th>${p.b.ticker}</th></tr></thead>
    <tbody>${sizes.map(k=>`<tr><td>${money(k)}</td>${[p.a,p.b].map(r=>`<td>${out(r,k)===null?'—':fmt(out(r,k),2)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p>CoinGecko mark times: ${p.a.ticker} ${date(p.a.asOf)}; ${p.b.ticker} ${date(p.b.asOf)}. See token rows for raw inputs and timestamps.</p>
    <p>Issue fingerprint (SHA-256): <code>${fingerprint}</code></p>`)
  $('#share').onclick=async()=>{
    const link=new URL(location.href)
    link.search=new URLSearchParams({pair:key(p),size,issue:started})
    const btn=$('#share')
    try{await navigator.clipboard.writeText(link.href);btn.textContent='Copied!'}
    catch{if(btn.isConnected)window.prompt('Copy this challenge link:',link.href)}
  }
  $('#next').onclick=()=>{choice=null;index=last?0:index+1;if(last)score=0;card();$('[data-answer]').focus({preventScroll:true})}
}
function table(){
  $('#sort').textContent=byCap?'Sort by quote ↓':'Sort by cap ↓'
  const ordered=rows.slice().sort((a,b)=>{
    if(byCap)return b.cap-a.cap
    const left=out(a),right=out(b)
    if(left===null)return right===null?0:1
    if(right===null)return -1
    return right-left
  })
  $('.data tbody').innerHTML=ordered.map(r=>{
    const amount=out(r)
    const change=amount===null?null:100*(amount/size-1)
    return `<tr><td><button>${r.ticker}</button></td><td>${cap(r)}</td>
    <td class="wide">${amount===null?'':`<div class="bar"><div style="width:${Math.min(100,100*amount/size)}%"></div></div>`}</td>
    <td class="${amount===null?'no-route':''}">${amount===null?'No route':fmt(amount,2)}</td><td class="${change===null?'':Math.abs(change)<0.01?'neutral':change<0?'loss':''}">${change===null?'—':delta(change)}</td><td>↗</td></tr>`
  }).join('')
  document.querySelectorAll('.data tbody tr').forEach((tr,i)=>tr.onclick=()=>evidence(ordered[i]))
}
function draw(){
  $('#lede').textContent=`Two Solana tokens. Similar market caps. Guess which received the higher indicative Jupiter quote for a ${money(size)} position. Recorded ${date(started).slice(0,10)} · no transaction.`
  $('#sizes').innerHTML=sizes.map(k=>`<button aria-pressed="${k===size}">${money(k)}</button>`).join('')
  const current=stats(rows,size)
  $('#finding').textContent=current.band.decisive<5
    ?`Too close to call at ${money(size)}.`
    :`Smaller coin quoted more in ${current.band.reversals} of ${current.band.decisive} decisive matchups (within 25% of each other) · ${current.all.reversals} of ${current.all.decisive} across all ${rows.length} tokens`
  $('#context').textContent=`Only gaps of at least 0.5% of position size count as decisive. The band includes pairs with cap gaps from 1% to 25%; the all-token count has no 25% upper cap. This hand-picked convenience sample of well-known memes is not the long tail, and the pairs reuse tokens.`
  $('#counts').innerHTML=sizes.map(k=>{
    const s=stats(rows,k).band
    const percent=s.decisive?100*s.reversals/s.decisive:0
    return `<button aria-pressed="${k===size}"><span>${money(k)} position</span><b>${s.decisive<5?'Too close':fmt(percent,1)+'%'}</b><span>${s.reversals} / ${s.decisive} decisive · ${s.pairs} pairs</span><div class="bar"><div style="width:${percent}%"></div></div></button>`
  }).join('')
  for(const selector of ['#counts','#sizes']) document.querySelectorAll(selector+' button').forEach((btn,i)=>btn.onclick=()=>{
    if(size===sizes[i])return
    size=sizes[i];score=index=0;choice=null
    $('#notice').hidden=true
    history.replaceState(null,'','?size='+size)
    draw()
    document.querySelectorAll(selector+' button')[i].focus({preventScroll:true})
    if(selector==='#counts')$('#finding').scrollIntoView({block:'center'})
  })
  table()
  card()
}
$('#sort').onclick=()=>{byCap=!byCap;table()}
draw()
}
