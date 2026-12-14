import test from 'node:test'
import assert from 'node:assert/strict'
import {
  units,orderURL,proceeds,pairs,allPairs,pair,stats,sizes,usdc,tieShare,capGap,validateIssue,
  validateSurvey,normalizeSurvey,spearman,surveyLede,surveySummary
} from '../site/model.js'
import issue from '../site/issue.json' with {type:'json'}
import survey from '../site/survey.json' with {type:'json'}

test('decimal and exponential marks floor without float error',()=>{
  assert.equal(units(100,0.1,6),'1000000000')
  assert.equal(units(100,3e-7,5),'33333333333333')
  for(const price of [0,NaN,Infinity,1e-24,1e10])assert.throws(()=>units(100,price,3))
})
test('routes to USDC and preserves atomic amount',()=>{
  const url=new URL(orderURL('mint','34005566778899001'))
  assert.deepEqual(Object.fromEntries(url.searchParams),{inputMint:'mint',outputMint:usdc,amount:'34005566778899001'})
})
test('tie threshold excludes gaps just under 0.5% and includes the boundary',()=>{
  const a={cap:101,quotes:{100:{out:'100000000'}}}
  const b={cap:100,quotes:{100:{out:'100499999'}}}
  assert.equal(tieShare,0.005)
  assert.equal(pairs([a,b],100)[0].decisive,false)
  b.quotes[100].out='100500000'
  assert.equal(pairs([a,b],100)[0].decisive,true)
})
test('cap gaps under 1% are not paired',()=>{
  const a={cap:1009,quotes:{100:{out:'99000000'}}}
  const b={cap:1000,quotes:{100:{out:'97500000'}}}
  assert.equal(capGap,0.01)
  assert.deepEqual(pairs([a,b],100),[])
})
test('band and unrestricted stats count the same fixture differently',()=>{
  const rows=[
    {cap:250,quotes:{1000:{out:'1000000000'}}},
    {cap:200,quotes:{1000:{out:'1010000000'}}},
    {cap:100,quotes:{1000:{out:'980000000'}}}
  ]
  assert.equal(pairs(rows,1000).length,1)
  assert.equal(allPairs(rows,1000).length,3)
  assert.deepEqual(stats(rows,1000),{
    band:{pairs:1,decisive:1,reversals:1},
    all:{pairs:3,decisive:3,reversals:1}
  })
})
test('missing quotes are excluded from pair counts',()=>{
  const a={cap:100,quotes:{100:{out:'99000000'}}}
  const b={cap:125,quotes:{100:{out:'98750000'}}}
  const missing={cap:101,quotes:{100:{out:null}}}
  assert.equal(proceeds(missing,100),null)
  assert.deepEqual(pairs([a,b,missing],100),[{a:b,b:a,difference:0.25,decisive:false}])
  assert.equal(pair([a,{...b,cap:126}],100),undefined)
})
test('published issue has consistent marks, unique mints and time-bounded quotes',()=>{
  assert.equal(validateIssue(issue),issue)
  const {rows,started,finished}=issue
  assert.equal(new Set(rows.map(r=>r.mint)).size,rows.length)
  assert.equal(new Set(rows.map(r=>r.ticker)).size,rows.length)
  assert.ok(Date.parse(finished)-Date.parse(started)<=300000)
  for(const k of sizes){
    for(const r of rows){
      const q=r.quotes[k]
      assert.equal(q.amount,units(k,r.price,r.decimals))
      assert.ok(q.at>=started&&q.at<=finished)
      assert.ok(Math.abs(Date.parse(started)-Date.parse(r.asOf))<900000)
      if(q.out!==null)assert.match(q.out,/^[1-9]\d*$/)
    }
  }
})
test('refuse timestamps that do not use the exact UTC format, including missing Z',()=>{
  const mutations=[
    copy=>{copy.started=copy.started.replace('Z','')},
    copy=>{copy.finished=copy.finished.replace('Z','')},
    copy=>{copy.rows[0].asOf=copy.rows[0].asOf.replace('Z','')},
    copy=>{copy.rows[0].quotes[100].at=copy.rows[0].quotes[100].at.replace('Z','')},
    copy=>{copy.started='Dec 12, 2026 18:07:23 UTC'}
  ]
  for(const mutate of mutations){
    const copy=structuredClone(issue)
    mutate(copy)
    assert.throws(()=>validateIssue(copy))
  }
  for(const k of sizes){
    const copy=structuredClone(issue)
    copy.rows[0].quotes[k].at=copy.rows[0].quotes[k].at.replace('Z','')
    assert.throws(()=>validateIssue(copy))
  }
})
test('refuse a quote output above 1.05 times its position size',()=>{
  const copy=structuredClone(issue)
  copy.rows[0].quotes[100].out='105000001'
  assert.throws(()=>validateIssue(copy),/quote/)
})
test('refuse duplicate tickers',()=>{
  const copy=structuredClone(issue)
  copy.rows[1].ticker=copy.rows[0].ticker
  assert.throws(()=>validateIssue(copy),/header/)
})
test('refuse the USDC mint as a token mint',()=>{
  const copy=structuredClone(issue)
  copy.rows[0].mint=usdc
  assert.throws(()=>validateIssue(copy),/mark/)
})
test('refuse the System Program mint',()=>{
  const copy=structuredClone(issue)
  copy.rows[0].mint='11111111111111111111111111111111'
  assert.throws(()=>validateIssue(copy),/mark/)
})
test('refuse a mint that decodes to only 31 bytes',()=>{
  const copy=structuredClone(issue)
  copy.rows[0].mint='1'.repeat(31)
  assert.throws(()=>validateIssue(copy),/mark/)
})
test('refuse fewer than ten rows',()=>{
  const copy=structuredClone(issue)
  copy.rows=copy.rows.slice(0,9)
  copy.marketPath=`coins/markets?vs_currency=usd&ids=${copy.rows.map(r=>r.id).join(',')}&precision=full`
  assert.throws(()=>validateIssue(copy),/header/)
})
test('refuse when fewer than 80% of quotes are present at a size',()=>{
  const copy=structuredClone(issue)
  for(const row of copy.rows.slice(0,4))row.quotes[100].out=null
  assert.throws(()=>validateIssue(copy),/quotes/)
})
test('refuse fewer than five decisive band pairs at $100,000',()=>{
  const copy=structuredClone(issue)
  for(const row of copy.rows)row.quotes[100000].out='100000000000'
  assert.throws(()=>validateIssue(copy),/matchups/)
})
test('allow a marked missing route and refuse stale or mis-sized observations',()=>{
  const copy=structuredClone(issue)
  const q=copy.rows[0].quotes[100]
  q.out=null
  assert.equal(validateIssue(copy),copy)
  q.amount='0'
  assert.throws(()=>validateIssue(copy),/quote/)
  assert.throws(()=>validateIssue({...issue,finished:new Date(Date.parse(issue.started)+300001).toISOString()}))
  assert.throws(()=>validateIssue({...issue,rows:[]}))
  const stale=structuredClone(issue)
  stale.rows[0].asOf=new Date(Date.parse(issue.started)-900001).toISOString()
  assert.throws(()=>validateIssue(stale),/mark/)
})

test('golden survey test reproduces authoritative analyze-survey.mjs numbers',()=>{
  assert.equal(validateSurvey(survey),survey)
  const norm=normalizeSurvey(survey)
  assert.equal(norm.totalRows,300)
  assert.equal(norm.skippedRows.length,19)
  assert.equal(norm.rows.length,281)

  const expectedBand={
    100:{pairs:4202,decisive:2615,reversals:1271},
    1000:{pairs:4202,decisive:3579,reversals:1760},
    10000:{pairs:4202,decisive:4076,reversals:1993},
    100000:{pairs:4088,decisive:3988,reversals:1963},
  }
  const s100=surveySummary(norm.rows,100)
  const s1k=surveySummary(norm.rows,1000)
  const s10k=surveySummary(norm.rows,10000)
  const s100k=surveySummary(norm.rows,100000)

  for(const [k,summary] of [[100,s100],[1000,s1k],[10000,s10k],[100000,s100k]]){
    assert.deepEqual(summary.band,expectedBand[k])
  }
  assert.equal(s10k.n,277)
  assert.deepEqual(surveyLede(10000,s10k.band).match(/1,993 of 4,076/g),['1,993 of 4,076'])
  assert.match(surveyLede(100000,s100k.band),/\$100,000.*1,963 of 3,988/)
  assert.equal(s10k.medianRatio.toFixed(4),'0.8231')
  assert.equal(s10k.below90,205)
  assert.equal(s100k.medianRatio.toFixed(4),'0.3216')
  assert.equal(s10k.correlations.cap.toFixed(3),'0.677')
  assert.equal(s10k.correlations.fdv.toFixed(3),'0.670')
  assert.equal(s10k.correlations.volume.toFixed(3),'0.527')
  assert.equal(s10k.correlations.volCap.toFixed(3),'0.308')
  assert.equal(spearman([1,2,2,4],[10,20,30,40]).toFixed(3),'0.949')
})

test('validateSurvey refuses corrupted survey payloads',()=>{
  const badCategory=structuredClone(survey)
  badCategory.categoryPath='coins/markets?wrong=1'
  assert.throws(()=>validateSurvey(badCategory),/header/)

  const dupId=structuredClone(survey)
  dupId.rows[1].id=dupId.rows[0].id
  assert.throws(()=>validateSurvey(dupId),/header/)

  const badMint=structuredClone(survey)
  badMint.rows[0].mint=usdc
  assert.throws(()=>validateSurvey(badMint),/mint/)

  const badTs=structuredClone(survey)
  badTs.started=badTs.started.replace('Z','')
  assert.throws(()=>validateSurvey(badTs),/header/)

  const inflated=structuredClone(survey)
  inflated.rows[0].quotes[100].out='126000000'
  assert.throws(()=>validateSurvey(inflated),/quote/)
})
