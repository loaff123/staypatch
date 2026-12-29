// All methods receive the same validated job. A free interval is half-open.
function index(job){
  const calendar=Array.from({length:job.rooms+1},()=>[])
  job.stays.forEach(([,a,b,home],i)=>calendar[home].push({a,b,i}))
  return (room,a,b)=>calendar[room].filter(row=>a<row.b&&row.a<b)
}

export function nightly(job){
  const busy=index(job),[a,b,allowed]=job.request
  for(let t=a;t<b;t++)if(!allowed.some(r=>!busy(r,t,t+1).length))return false
  return true
}

export function direct(job){
  const busy=index(job),[a,b,allowed]=job.request
  return allowed.some(r=>!busy(r,a,b).length)
}

// For each candidate room, move only stays directly displaced by the
// request. They came from one room, so their intervals cannot overlap.
// Choosing any free destination per stay solves this restricted problem
// exactly, including any nights outside the requested date range.
export function local(job){
  const busy=index(job),[start,end,allowed]=job.request
  let best=null
  outer:for(const first of allowed){
    const assignment=job.stays.map(s=>s[3])
    let cost=0,changes=0
    for(const {i,a,b} of busy(first,start,end)){
      const room=job.stays[i][5].find(r=>r!==first&&!busy(r,a,b).length)
      if(room===undefined)continue outer
      assignment[i]=room
      cost+=job.stays[i][4]
      changes++
    }
    if(!best||cost<best.cost||(cost===best.cost&&changes<best.changes))
      best={cost,changes,first,assignment}
  }
  return best
}

export function compare(job){
  return {nightly:nightly(job),direct:direct(job),local:local(job)}
}
