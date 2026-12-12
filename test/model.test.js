import test from 'node:test'
import assert from 'node:assert/strict'
import {units,orderURL,proceeds,pairs,pair,sizes,usdc,validateIssue} from '../site/model.js'
import issue from '../site/issue.json' with {type:'json'}

test('decimal and exponential marks floor without float error',()=>{
  assert.equal(units(100,0.1,6),'1000000000')
  assert.equal(units(100,3e-7,5),'33333333333333')
  for(const price of [0,NaN,Infinity,1e-24,1e10])assert.throws(()=>units(100,price,3))
})
test('routes to USDC and preserves atomic amount',()=>{
  const url=new URL(orderURL('mint','34005566778899001'))
  assert.deepEqual(Object.fromEntries(url.searchParams),{inputMint:'mint',outputMint:usdc,amount:'34005566778899001'})
})
test('all eligible pairs counted once including boundary, no missing quotes',()=>{
  const a={cap:100,quotes:{100:{out:'99000000'}}}
  const b={cap:125,quotes:{100:{out:'97500000'}}}
  const missing={cap:101,quotes:{100:{out:null}}}
  assert.equal(proceeds(missing,100),null)
  assert.deepEqual(pairs([a,b,missing],100),[{a:b,b:a,difference:1.5}])
  assert.equal(pair([a,{...b,cap:126}],100),undefined)
})
test('published issue has consistent marks, unique mints and time-bounded quotes',()=>{
  assert.equal(validateIssue(issue),issue)
  const {rows,started,finished}=issue
  assert.equal(new Set(rows.map(r=>r.mint)).size,rows.length)
  assert.ok(Date.parse(finished)-Date.parse(started)<=300000)
  for(const k of sizes){
    assert.ok(pairs(rows,k).length>=5)
    for(const r of rows){
      const q=r.quotes[k]
      assert.equal(q.amount,units(k,r.price,r.decimals))
      assert.ok(q.at>=started&&q.at<=finished)
      assert.ok(Math.abs(Date.parse(started)-Date.parse(r.asOf))<900000)
      if(q.out!==null)assert.match(q.out,/^[1-9]\d*$/)
    }
  }
})
test('refuse incomplete, stale and mis-sized observations; allow a marked missing route',()=>{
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
