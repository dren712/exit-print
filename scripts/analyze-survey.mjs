import fs from 'node:fs'
const s=JSON.parse(fs.readFileSync('site/survey.json'))
const rank=a=>{const o=a.map((v,i)=>[v,i]).sort((x,y)=>x[0]-y[0]);const r=Array(a.length);for(let i=0;i<o.length;){let j=i;while(j+1<o.length&&o[j+1][0]===o[i][0])j++;for(let k=i;k<=j;k++)r[o[k][1]]=(i+j)/2;i=j+1}return r}
const pear=(x,y)=>{const n=x.length,mx=x.reduce((a,b)=>a+b)/n,my=y.reduce((a,b)=>a+b)/n;let a=0,b=0,c=0;for(let i=0;i<n;i++){a+=(x[i]-mx)*(y[i]-my);b+=(x[i]-mx)**2;c+=(y[i]-my)**2}return a/Math.sqrt(b*c)}
const sp=(x,y)=>pear(rank(x),rank(y))
const valid=s.rows.filter(r=>!r.skipped&&r.cap>0&&r.fdv>0&&r.volume>0)
console.log('rows',s.rows.length,'skipped',s.rows.filter(r=>r.skipped).length,'valid',valid.length)
console.log('cap range',Math.min(...valid.map(r=>r.cap)),Math.max(...valid.map(r=>r.cap)))
for(const k of [100,1000,10000,100000]){
 const rs=valid.filter(r=>r.quotes?.[k]?.out!=null)
 const y=rs.map(r=>Number(r.quotes[k].out)/1e6/k)
 const f={cap:rs.map(r=>r.cap),fdv:rs.map(r=>r.fdv),volume:rs.map(r=>r.volume),'vol/cap':rs.map(r=>r.volume/r.cap)}
 const med=[...y].sort((a,b)=>a-b)[y.length>>1]
 console.log(`$${k} n=${rs.length} median ratio ${med.toFixed(4)} below90%=${y.filter(v=>v<0.9).length} below50%=${y.filter(v=>v<0.5).length}`, Object.entries(f).map(([n,x])=>`${n} rho=${sp(x,y).toFixed(3)}`).join(' '))
}
console.log('skip reasons',[...new Set(s.rows.map(r=>r.skipped).filter(Boolean))].slice(0,10))
for(const k of [100,1000,10000,100000]){
 const rs=valid.filter(r=>r.quotes?.[k]?.out!=null).sort((a,b)=>a.cap-b.cap)
 let p=0,d=0,rev=0,maxSpread=null
 for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){
  const a=rs[i],b=rs[j]; if(b.cap<a.cap*1.01) continue; if(b.cap>a.cap*1.25) break
  p++; const diff=(Number(b.quotes[k].out)-Number(a.quotes[k].out))/1e6
  if(Math.abs(diff)>=0.005*k){d++; if(diff<0){rev++; const g=-diff; if(!maxSpread||g>maxSpread.g)maxSpread={g,a:a.ticker,ac:a.cap,ao:Number(a.quotes[k].out)/1e6,b:b.ticker,bc:b.cap,bo:Number(b.quotes[k].out)/1e6}}}
 }
 console.log(`$${k}: band pairs ${p}, decisive ${d}, smaller-cap higher ${rev} (${(100*rev/d).toFixed(1)}%)`, JSON.stringify(maxSpread))
}
