// Enumerate calendars with two rooms and three nights. A booking is
// either locked or flexible. Its weight equals its length. The oracle
// tries each ordered guest path, then places the other stays recursively.
import {solve} from './core.mjs'
import assert from 'node:assert/strict'

function* calendars(room,t=1){
  if(t>3){yield [];return}
  yield* calendars(room,t+1)
  for(let e=t+1;e<=4;e++){
    for(const allowed of [[room],[1,2]]){
      for(const tail of calendars(room,e))
        yield [['G'+room+t,t,e,room,e-t,allowed],...tail]
    }
  }
}

function assignments({stays,request:[a,b,allowed]},k){
  const candidates=[]
  for(const i of allowed)for(const j of allowed){
    if((i===j)!==(k===0))continue
    const mask=[0,0,0,0]
    for(let t=a;t<b;t++)mask[t]=1<<(t<a+k?i:j)
    function place(index,score,moved){
      if(index===stays.length){
        candidates.push([score,moved])
        return
      }
      const [,s,e,home,w,options]=stays[index]
      room:for(const q of options){
        for(let t=s;t<e;t++)if(mask[t]&(1<<q))continue room
        for(let t=s;t<e;t++)mask[t]|=1<<q
        // At most six existing bookings, so 10 separates the two objectives.
        place(index+1,score+(q===home?0:10*w+1),q===home?moved:[...moved,index])
        for(let t=s;t<e;t++)mask[t]^=1<<q
      }
    }
    place(0,0,[])
  }
  return candidates
}

let jobs=0,options=0,feasible=0
const choices=[[1],[2],[1,2]]
for(const x of calendars(1))for(const y of calendars(2)){
  const stays=[...x,...y]
  for(let a=1;a<=3;a++)for(let b=a+1;b<=4;b++)for(const allowed of choices){
    const job={rooms:2,nights:3,request:[a,b,allowed],stays}
    const result=solve(job)
    jobs++
    assert.equal(result.options.length,b-a)
    result.options.forEach((o,k)=>{
      options++
      const candidates=assignments(job,k)
      if(!candidates.length)return assert.equal(o,null)
      feasible++
      const best=Math.min(...candidates.map(([s])=>s))
      const winners=candidates.filter(([s])=>s===best)
      assert.equal(o.cost,Math.floor(best/10))
      assert.equal(o.changes,best%10)
      assert.equal(o.count,String(winners.length))
      assert.deepEqual(o.must,stays.flatMap((_,i)=>winners.every(([,m])=>m.includes(i))?[i]:[]))
      assert.deepEqual(o.may,stays.flatMap((_,i)=>winners.some(([,m])=>m.includes(i))?[i]:[]))
    })
  }
}
assert.deepEqual([jobs,options,feasible],[30258,50430,8124])
console.log('PASS two rooms, three nights,',jobs,'jobs,',options,'options,',feasible,'feasible')
