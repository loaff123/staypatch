const int=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max
const tuple=(row,n)=>Array.isArray(row)&&row.length===n
export function validate(job){
  if(!job||Object.keys(job).sort().join(' ')!=='nights request rooms stays'||Object.keys(job).length!==4)
    throw Error('fields')
  const {rooms,nights,stays,request}=job
  if(!int(rooms,2,6)||!int(nights,1,42))throw Error('size')
  const dates=(s,e)=>int(s,1,nights)&&int(e,s+1,nights+1)
  function eligible(list){
    if(!Array.isArray(list)||!list.length||list.length>rooms)return false
    let last=0
    for(const r of list){
      if(!int(r,last+1,rooms))return false
      last=r
    }
    return true
  }
  if(!tuple(request,3)||!dates(...request)||!eligible(request[2]))throw Error('request')
  if(!Array.isArray(stays)||stays.length>120)throw Error('length')
  const occupied=new Set(),ids=new Set()
  for(const [i,row] of stays.entries()){
    if(!tuple(row,6))throw Error('row '+(i+1))
    const [id,s,e,home,w,list]=row
    if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,11}$/.test(id)||ids.has(id))
      throw Error('id '+(i+1))
    ids.add(id)
    if(!dates(s,e)||!int(w,1,999)||!eligible(list)||!list.includes(home))throw Error('row '+(i+1))
    for(let t=s;t<e;t++){
      const key=home*100+t
      if(occupied.has(key))throw Error('overlap '+(i+1))
      occupied.add(key)
    }
  }
  return job
}

// Each key has three bits per original room. Original rooms are unique
// among active bookings. The low three bits hold the incoming guest.
function merge(table,key,x){
  const old=table.get(key)
  if(!old||x.rank<old.rank)table.set(key,x)
  else if(x.rank===old.rank){
    old.count+=x.count
    old.must&=x.must
    old.may|=x.may
  }
}
function extend(table,row){
  const out=new Map()
  for(const [key,prev] of table){
    let used=0
    for(let bits=key;bits;bits>>>=3)used|=1<<(bits&7)
    for(const r of row.list){
      if(used&(1<<r))continue
      const changed=row.home!==0&&r!==row.home
      const flag=changed?row.flag:0n
      merge(out,key|(r<<row.shift),{
        rank:prev.rank+(changed?row.rank:0),
        count:prev.count,must:prev.must|flag,may:prev.may|flag,
        proof:prev.proof|row.code[r],guest:row.home?prev.guest:r
      })
    }
  }
  return out
}
function sweep(rows,nights,start,end,reverse){
  const cuts=[]
  let table=new Map([[0,{rank:0,count:1n,must:0n,may:0n,proof:0n,guest:0}]])
  for(let k=0;k<=nights;k++){
    const d=reverse?nights+1-k:k+1
    // Forget departures before arrivals. Keys remaining here describe
    // precisely the stays crossing the boundary immediately before night d.
    let remove=0
    for(const row of rows)if((reverse?row.s:row.e)===d)remove|=7<<row.shift
    if(remove){
      const out=new Map()
      for(const [key,x] of table)merge(out,key&~remove,{...x})
      table=out
    }
    if(start<d&&d<end)cuts[d]=table
    for(const row of rows)if((reverse?row.e:row.s)===d)table=extend(table,row)
  }
  return {cuts,full:table.get(0)}
}

function join(left,right,crossing,list){
  const best=new Map()
  for(const [key,a] of left){
    // A crossing booking was charged in both sweeps. Its assigned room
    // is fixed by this key, so the correction is constant in the group.
    let duplicate=0
    for(const row of crossing)if(((key>>row.shift)&7)!==row.home)duplicate+=row.rank
    for(const r of list){
      if((key&7)===r)continue
      const b=right.get((key&~7)|r)
      if(!b)continue
      merge(best,0,{rank:a.rank+b.rank-duplicate,count:a.count*b.count,
        must:a.must|b.must,may:a.may|b.may,proof:a.proof|b.proof,guest:a.guest,last:b.guest})
    }
  }
  return best.get(0)
}

export function solve(input){
  const job=structuredClone(validate(input))
  const [start,end,list]=job.request
  // Radix 121 preserves weighted-cost priority over at most 120 changes.
  const rows=job.stays.map(([,s,e,home,w,list],i)=>({
    s,e,home,list,rank:w*121+1,flag:1n<<BigInt(i),shift:3*home,
    code:Array.from({length:7},(_,r)=>BigInt(r)<<BigInt(3*i))
  }))
  rows.push({s:start,e:end,home:0,list,shift:0,code:Array(7).fill(0n)})
  function format(x){
    if(!x)return null
    const indices=mask=>job.stays.flatMap((_,i)=>mask&rows[i].flag?[i]:[])
    return {cost:Math.floor(x.rank/121),changes:x.rank%121,count:String(x.count),
      must:indices(x.must),may:indices(x.may),
      assignment:job.stays.map((_,i)=>Number((x.proof>>BigInt(3*i))&7n)),
      first:x.guest,last:x.last??x.guest}
  }
  const f=sweep(rows,job.nights,start,end,false)
  const b=sweep(rows,job.nights,start,end,true)
  if(f.full?.rank!==b.full?.rank||f.full?.count!==b.full?.count||
    f.full?.must!==b.full?.must||f.full?.may!==b.full?.may)throw Error('inconsistent')
  const options=[format(f.full)]
  for(let d=start+1;d<end;d++){
    const crossing=rows.filter(row=>row.home&&row.s<d&&row.e>d)
    options.push(format(join(f.cuts[d],b.cuts[d],crossing,list)))
  }
  return {job,options}
}
