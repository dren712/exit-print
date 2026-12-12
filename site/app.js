import {sizes, pairs, proceeds, orderURL, validateIssue} from './model.js'

const $ = s => document.querySelector(s)
const fmt = (n,digits=0) => n.toLocaleString('en-US',{maximumFractionDigits:digits, minimumFractionDigits:digits})
const money = n => '$'+fmt(n)
const cap = r => '$'+fmt(r.cap/1e6,2)+'M'
const date = time => new Date(time).toISOString().slice(0,19).replace('T',' ')+' UTC'
const delta = n => (n>0?'+':'')+fmt(n,2)+'%'
async function load() {
  try {
    const response = await fetch('issue.json',{signal:AbortSignal.timeout(10000)})
    if(!response.ok) throw Error()
    render(validateIssue(await response.json()))
  } catch {
    $('#lede').textContent='We couldn’t verify the recorded quotes. No results are shown.'
    $('#ticket').innerHTML='<h3>Issue unavailable</h3><div class="end"><button>Try again</button></div>'
    $('#ticket button').onclick=()=>location.reload()
  }
}
load()
function render(issue) {
const {rows,started,finished} = issue
const all = Object.fromEntries(sizes.map(k=>[k,pairs(rows,k)]))
const deck = Object.fromEntries(sizes.map(k=>[k,all[k].filter(p=>p.difference!==0)]))
const out = (r,k=size) => proceeds(r,k)
const stats = k => {
  const p=all[k]
  const surprises=p.filter(x=>x.difference>0).length
  return {surprises,total:p.length,percent:100*surprises/p.length}
}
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
function modal(html) {
  $('#content').innerHTML=html
  $('#content h3').id='detail-title'
  $('dialog').showModal()
}
$('#how').onclick=()=>modal(`<h3>How this issue works</h3>
  <p>We fixed a list of ${rows.length} Solana meme tokens before sampling. CoinGecko’s <a href="https://api.coingecko.com/api/v3/coins/list?include_platform=true">coin list</a> maps IDs to mints. Solana RPC verified initialized mints and decimals at finalized slot <a href="https://explorer.solana.com/block/${issue.slot}">${issue.slot}</a>.</p>
  <p>We divide each USD position by the <a href="https://api.coingecko.com/api/v3/${issue.marketPath}">CoinGecko mark</a>, round down to atomic units and request a Jupiter exact-input USDC quote. We compare one USDC to one dollar. No swap was sent. Network costs, execution slippage and USDC depegs are not modeled.</p>
  <p>We form every pair with two quotes where the larger market cap is at most 1.25× the smaller one. A reversal means the smaller token quoted more USDC. Counts use unrounded amounts. The challenge highlights the five widest absolute gaps, not a random sample. A shared pair plays first.</p>
  <p>Pairs reuse tokens, are not independent and do not represent all of Solana. Quotes were taken sequentially from ${date(started)} to ${date(finished)}. Marks and routes can change between observations, especially for tiny differences. Links re-query current APIs. Download the issue to audit the captured data.</p>`)

function evidence(r){
  const q=r.quotes[size]
  modal(`<h3>${r.ticker} / ${money(size)}</h3><dl>
    <dt>CoinGecko mark · ${date(r.asOf)}</dt><dd><a href="https://www.coingecko.com/en/coins/${r.id}">$${r.price} · ${money(r.cap)} cap</a></dd>
    <dt>Verified Solana mint · ${r.decimals} decimals</dt><dd><a href="https://explorer.solana.com/address/${r.mint}">${r.mint}</a></dd>
    <dt>Jupiter ExactIn · ${date(q.at)}</dt><dd>${q.amount} atomic units → ${q.out ? fmt(out(r),6)+' USDC':'unavailable'}</dd>
    <dt>Venues</dt><dd id="venues"></dd></dl>
    <a href="${orderURL(r.mint,q.amount)}">Request this size again ↗</a>`)
  $('#venues').textContent=q.venues?.join(' / ') || 'Not reported'
}
function card(){
  const p=deck[size][index]
  const best=p.difference>0?p.b:p.a
  const answers=(index%2?[p.b,p.a]:[p.a,p.b])
  const done=choice!==null
  const last=index===rounds()-1
  const gap=fmt(Math.abs(p.difference),2)
  $('#ticket').innerHTML=`<div class="score mono"><span>Round ${index+1} / ${rounds()}</span><span>${score} correct</span></div>
    <h3>${done?`${choice===best?'Correct.':'Not this time.'} ${best.ticker} quoted ${gap} more USDC.`:'Which sale quoted more USDC?'}</h3>
    <div class="choices">${answers.map((r,i)=>{
      const name=`<b>${r.ticker}</b><small>${cap(r)} cap</small>`
      return done?`<div class="${r===best?'winner':''}">${name}<strong>${fmt(out(r),2)}</strong><small>USDC ${choice===r?'· Your pick':''}</small></div>`:
        `<button data-answer="${i}">${name}<span class="pick">Pick ${r.ticker} →</span></button>`
    }).join('')}</div>
    <div class="end">${done?`<button id="share">Copy challenge</button><button id="receipt">Evidence</button><button id="next">${last?'Play again':'Next pair'} →</button>`:`<span>Same ${money(size)} paper value per sale</span><span>Cap gap ${fmt((p.a.cap/p.b.cap-1)*100,1)}%</span>`}</div>`
  if(!done){
    document.querySelectorAll('[data-answer]').forEach(btn=>btn.onclick=()=>{
      choice=answers[btn.dataset.answer]
      if(choice===best)score++
      card()
      $('#next').focus({preventScroll:true})
    })
    return
  }
  $('#receipt').onclick=()=>modal(`<h3>${p.a.ticker} vs ${p.b.ticker}</h3><p>Same nominal sale, four different sizes. USDC quoted by Jupiter.</p>
    <table><thead><tr><th>Mark</th><th>${p.a.ticker}</th><th>${p.b.ticker}</th></tr></thead>
    <tbody>${sizes.map(k=>`<tr><td>${money(k)}</td>${[p.a,p.b].map(r=>`<td>${out(r,k)===null?'—':fmt(out(r,k),2)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p>Data by CoinGecko API · ${date(started)}. See token rows for raw inputs and timestamps.</p>`)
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
  const ordered=rows.slice().sort((a,b)=>byCap?b.cap-a.cap:(out(b)||0)-(out(a)||0))
  $('.data tbody').innerHTML=ordered.map(r=>{
    const amount=out(r)
    const change=amount===null?null:100*(amount/size-1)
    return `<tr><td><button>${r.ticker}</button></td><td>${cap(r)}</td>
    <td class="wide"><div class="bar"><div style="width:${Math.min(100,100*amount/size)}%"></div></div></td>
    <td>${amount===null?'—':fmt(amount,2)}</td><td class="${change<0?'loss':''}">${change===null?'—':delta(change)}</td><td>↗</td></tr>`
  }).join('')
  document.querySelectorAll('.data tbody tr').forEach((tr,i)=>tr.onclick=()=>evidence(ordered[i]))
}
function draw(){
  $('#lede').textContent=`Two Solana tokens. Similar market caps. Pick which one had the better ${money(size)} sale quote. Recorded ${date(started).slice(0,10)} · no wallet or trades.`
  $('#sizes').innerHTML=sizes.map(k=>`<button aria-pressed="${k===size}">${money(k)}</button>`).join('')
  const {surprises,total}=stats(size)
  $('#finding').textContent=`The smaller coin led in ${surprises} of ${total} pairs.`
  $('#context').textContent=`At ${money(size)} per sale, that’s how often a smaller market cap came with a higher USDC quote. We counted every available pair within 25% by cap — not just the five biggest gaps in the test.`
  $('#counts').innerHTML=sizes.map(k=>{
    const s=stats(k)
    return `<button aria-pressed="${k===size}"><span>${money(k)} sale</span><b>${fmt(s.percent,1)}%</b><span>${s.surprises} / ${s.total} reversals</span><div class="bar"><div style="width:${s.percent}%"></div></div></button>`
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
