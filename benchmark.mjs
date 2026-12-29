// Synthetic occupancy tests. All timers exclude independent witness checks.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {solve} from './core.mjs'
import {nightly,direct,local} from './baselines.mjs'

const seed=0x4d415431
let state=seed
function draw(n){
  state^=state<<13
  state^=state>>>17
  state^=state<<5
  return Math.floor((state>>>0)*n/2**32)
}
function shuffle(a){
  for(let i=a.length-1;i>0;i--){
    const j=draw(i+1)
    ;[a[i],a[j]]=[a[j],a[i]]
  }
  return a
}
const ids=n=>Array.from({length:n},(_,i)=>i+1)
const groups=['quiet','mixed','locked','flexible','singleChoice','lastVacancy']
function generate(group){
  const rooms=3+draw(4),numbers=ids(rooms),nights=8+draw(12),stays=[]
  const length=2+draw(Math.min(10,nights)-1),a=1+draw(nights-length+1)
  const roomsWanted=group==='singleChoice'?1:group==='mixed'?1+draw(rooms):rooms
  const eligible=shuffle([...numbers]).slice(0,roomsWanted).sort((x,y)=>x-y)
  const request=[a,a+length,eligible]
  const dense=['singleChoice','flexible','lastVacancy'].includes(group)
  // In the dense groups, set aside one rotating physical vacancy per
  // requested night. This creates fragmented calendars without overselling.
  const reserved=[]
  if(dense)for(let t=a;t<a+length;t++)reserved[t]=1+draw(rooms)
  const fill={quiet:22,mixed:40,locked:45,flexible:66,singleChoice:52,lastVacancy:92}[group]
  const lock=group==='locked'?65:group==='flexible'?0:15
  for(const room of numbers){
    for(let t=1;t<=nights;){
      if(reserved[t]===room||draw(100)>=fill){t++;continue}
      let end=Math.min(nights+1,t+1+draw(4))
      for(let i=t+1;i<end;i++)if(reserved[i]===room)end=i
      const locked=draw(100)<lock
      const options=numbers.filter(r=>r===room||(!locked&&(group==='flexible'||draw(100)<60)))
      stays.push(['B'+(stays.length+1),t,end,room,1+draw(9),options])
      t=end
    }
  }
  return {rooms,nights,stays:shuffle(stays),request}
}
function stressJob(){
  const stays=[],rooms=6,nights=42
  // 24 consecutive batches of five incumbents. The empty room rotates.
  for(let i=0;i<24;i++){
    const a=1+Math.floor(i*nights/24),b=1+Math.floor((i+1)*nights/24)
    for(const room of ids(rooms))if(room!==i%rooms+1)
      stays.push(['S'+stays.length,a,b,room,1,ids(rooms)])
  }
  return {rooms,nights,stays,request:[1,43,ids(rooms)]}
}
const diff=(a,b)=>a.cost-b.cost||a.changes-b.changes
function verify(job,p,k){
  if(!p)return
  const [a,b,allowed]=job.request,last=p.last??p.first
  assert.ok(allowed.includes(p.first)&&allowed.includes(last))
  assert.equal(k===0,p.first===last)
  const occupied=Array.from({length:job.nights+1},()=>new Set())
  for(let t=a;t<b;t++)occupied[t].add(t<a+k?p.first:last)
  let cost=0,changes=0
  assert.equal(p.assignment.length,job.stays.length)
  job.stays.forEach(([,start,end,home,weight,list],i)=>{
    const r=p.assignment[i]
    assert.ok(list.includes(r))
    if(r!==home){cost+=weight;changes++}
    for(let t=start;t<end;t++){
      assert.ok(!occupied[t].has(r))
      occupied[t].add(r)
    }
  })
  assert.equal(cost,p.cost)
  assert.equal(changes,p.changes)
}
const methods={nightly,direct,local,exact:solve}
const times=Object.fromEntries(Object.keys(methods).map(k=>[k,[]]))
function permutations(seq){
  if(!seq.length)return [[]]
  return seq.flatMap(m=>permutations(seq.filter(x=>x!==m)).map(tail=>[m,...tail]))
}
const orders=permutations(Object.keys(methods))
function run(job,group,order,warm=false){
  const result={}
  for(const key of order){
    const t=performance.now()
    result[key]=methods[key](job)
    const ms=performance.now()-t
    if(!warm)times[key].push(ms)
  }
  const {nightly,direct,local,exact}=result
  const [same,...moves]=exact.options
  const [a,b]=job.request
  assert.equal(exact.options.length,b-a)
  exact.options.forEach((p,k)=>verify(job,p,k))
  verify(job,local,0)
  assert.ok(!direct||nightly)
  assert.equal(direct,same?.cost===0)
  assert.equal(direct,local?.cost===0)
  assert.ok(!local||(same&&diff(same,local)<=0))
  const split=moves.filter(Boolean).sort(diff)[0]??null
  function brief(p){
    return p?{cost:p.cost,changes:p.changes,first:p.first,last:p.last??p.first}:null
  }
  return {group,job,nightly,direct,local:brief(local),same:brief(same),split:brief(split),
    switchNight:split?a+1+moves.indexOf(split):null}
}
function summary(rows){
  const n=f=>rows.filter(f).length
  return {
    jobs:rows.length,continuous:n(r=>r.same),infeasible:n(r=>!r.same),
    nightly:{yes:n(r=>r.nightly),falsePositive:n(r=>r.nightly&&!r.same),
      falseNegative:n(r=>!r.nightly&&r.same)},
    direct:{yes:n(r=>r.direct),missed:n(r=>r.same&&!r.direct)},
    local:{betterByCost:n(r=>r.local&&r.same.cost<r.local.cost),
      betterByChangesOnly:n(r=>r.local&&r.same.cost===r.local.cost&&r.same.changes<r.local.changes),
      ties:n(r=>r.local&&!diff(r.same,r.local)),missed:n(r=>!r.local&&r.same)},
    allowOneMove:{newlyFeasible:n(r=>!r.same&&r.split),lowerDisruption:n(r=>r.same&&r.split&&diff(r.split,r.same)<0),
      stillInfeasible:n(r=>!r.same&&!r.split)}
  }
}
const jobs=[]
for(let i=0;i<96;i++)for(const group of groups)
  jobs.push([generate(group),group,orders[i%orders.length]])
for(const args of jobs.slice(0,24))run(...args,true)
const rows=jobs.map(args=>run(...args))
function sample(f){
  return rows.filter(f).sort((a,b)=>a.job.stays.length-b.job.stays.length)[0]??null
}
const examples={
  nightlyFalsePositive:sample(r=>r.nightly&&!r.same),
  nightlyFalseNegative:sample(r=>!r.nightly&&r.same),
  localMiss:sample(r=>!r.local&&r.same),
  localGap:sample(r=>r.local&&diff(r.same,r.local)<0),
  localTie:sample(r=>r.local&&r.local.cost&&!diff(r.same,r.local)),
  splitOnly:sample(r=>!r.same&&r.split),
  splitCheaper:sample(r=>r.same&&r.split&&diff(r.split,r.same)<0),
  noFit:sample(r=>!r.same&&!r.split)
}
const ms={}
for(const [key,values] of Object.entries(times)){
  values.sort((a,b)=>a-b)
  const at=p=>+values[Math.ceil(p*values.length)-1].toFixed(5)
  ms[key]={p50:at(.5),p95:at(.95),max:at(1)}
}
const job=stressJob(),start=performance.now(),report=solve(job)
ms.stress=+(performance.now()-start).toFixed(5)
assert.equal(report.options.length,42)
// At a boundary between batches the minimum for each room pair is
// achieved uniquely, by shifting each displaced stay to that batch's
// vacancy. A switch inside a batch is impossible with five fixed guests.
// For a break after 6q + r batches, r rooms have one extra vacancy in
// the prefix and the other 6-r rooms have one extra in the suffix.
const boundaries=Array.from({length:24},(_,i)=>Math.floor(i*42/24))
report.options.forEach((p,k)=>{
  const i=boundaries.indexOf(k)
  if(i<0)return assert.equal(p,null)
  const r=i%6
  assert.ok(p)
  verify(job,p,k)
  assert.equal(p.cost,r?19:20)
  assert.equal(p.count,String(i===0?6:r?r*(6-r):30))
})
const [same]=report.options
assert.equal(same.cost,20)
assert.equal(same.changes,20)
assert.equal(same.count,'6')
const stress={job,same,options:report.options.length,feasible:report.options.filter(Boolean).length}
const rssKiB=process.resourceUsage().maxRSS
console.log(JSON.stringify({seed,warmups:24,groups,
  design:'Synthetic. 96 jobs per group, all 24 method orders four times per group. Identical inputs. Single thread, no timeout. Exact computes all options and ties. Baselines consider continuous accommodation only.',
  measures:'Truth is continuous feasibility after unrestricted eligible reassignments. Nightly tests the current eligible stock each night. Local improvements are by exact over local. Missed means a false negative. Allowing one move compares against continuous under the same objective, ignoring any cost of moving the new guest. RSS is Linux peak KiB.',
  all:summary(rows),byGroup:Object.fromEntries(groups.map(g=>[g,summary(rows.filter(r=>r.group===g))])),
  examples,stress,ms,rssKiB},null,2))
if(ms.stress>=5000||rssKiB>=384*1024)process.exitCode=1
