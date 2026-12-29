import {validate} from './core.mjs'

export function parse(raw){
  const job=validate(JSON.parse(raw))
  // Restrict input to literal ASCII identifiers and decimal integer tokens.
  if(raw.includes('\\')||raw.replace(/[ \t\n\r]+/g,'')!==JSON.stringify(job))
    throw Error('Use unique keys, unescaped text and plain integers')
  return job
}

export function csv({job,options},index){
  if(!Number.isInteger(index)||!options[index])throw Error('No plan at this index')
  const {first,last,assignment,must,may}=options[index]
  const [s,e]=job.request
  const rows=[['type','id','arrival','checkout','original_room','proposed_room','weight','change_across_optima']]
  job.stays.forEach(([id,a,b,r,w,list],i)=>{
    rows.push(['existing',id,a,b,r,assignment[i],w,list.length===1?'locked':
      must.includes(i)?'always':may.includes(i)?'sometimes':'never'])
  })
  rows.push(['request','',s,index?s+index:e,'',first,'',''])
  if(index)rows.push(['request','',s+index,e,'',last,'',''])
  return rows.map(row=>row.join(',')+'\r\n').join('')
}
