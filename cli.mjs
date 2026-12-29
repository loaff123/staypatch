import {readFileSync,statSync} from 'node:fs'
import {solve} from './core.mjs'
import {compare} from './baselines.mjs'
import {parse,csv} from './formats.mjs'

function read(file){
  const meta=statSync(file)
  if(!meta.isFile()||meta.size>1048576)throw Error('Expected a file up to 1 MiB')
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(readFileSync(file))
}
function main([op,file,arg,...rest]){
  const usage='Usage: node cli.mjs demo | plan FILE | csv FILE INDEX | verify FILE REPORT'
  if(rest.length)throw Error(usage)
  if(op==='demo'&&file===undefined){
    const job=parse(read(new URL('./examples/lodge.json',import.meta.url)))
    const {nightly,direct,local}=compare(job)
    console.log('Free each night:',nightly,'Same room free:',direct,'Direct conflicts alone suffice:',!!local)
    const names=idx=>idx.map(i=>job.stays[i][0]).join(',')||'-'
    solve(job).options.forEach((o,i)=>{
      const label=i?'Switch before night '+(i+job.request[0]):'One room'
      console.log(label,o?
        `rooms ${o.first}→${o.last}, cost ${o.cost}, ${o.changes} edits, ${o.count} best plans, always ${names(o.must)}, sometimes ${names(o.may.filter(k=>!o.must.includes(k)))}`:'no fit')
    })
    return
  }
  if(!file||!['plan','csv','verify'].includes(op)||(op==='plan')!==(arg===undefined))throw Error(usage)
  const result=solve(parse(read(file)))
  if(op==='csv'){
    if(!/^(0|[1-9][0-9]?)$/.test(arg))throw Error('Invalid index')
    return process.stdout.write(csv(result,Number(arg)))
  }
  const raw=JSON.stringify(result)+'\n'
  if(op==='plan')return process.stdout.write(raw)
  if(read(arg)!==raw)throw Error('Report mismatch')
  console.log('Verified')
}
try{main(process.argv.slice(2))}catch(e){
  console.error(e instanceof SyntaxError?'Invalid JSON':e.message)
  process.exitCode=1
}
