import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {solve,validate} from './core.mjs'
import {compare} from './baselines.mjs'
import {parse,csv} from './formats.mjs'

const example='examples/lodge.json'
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
const lodge=parse(read(example))
const job=(stays=[],request=[1,3,[1,2]],rooms=2,nights=2)=>({rooms,nights,stays,request})
const blocked=job([['A',1,2,1,1,[1]],['B',2,3,2,1,[2]]])

test('One night ends at checkout and has no switch boundary',()=>{
  const {options}=solve(job([],[1,2,[1,2]],2,1))
  assert.equal(options.length,1)
  assert.equal(options[0].count,'2')
  assert.equal(options[0].first,options[0].last)
})

test('Exactly one switch counts ordered pairs of different rooms',()=>{
  const options=solve(job([],[1,4,[1,2,4]],4,3)).options
  assert.deepEqual(options.map(o=>o.count),['3','6','6'])
  for(const o of options.slice(1))assert.notEqual(o.first,o.last)
})

test('Nightly gaps with locks admit a split only',()=>{
  assert.deepEqual(compare(blocked),{nightly:true,direct:false,local:null})
  assert.deepEqual(solve(blocked).options,[null,{
    cost:0,changes:0,count:'1',must:[],may:[],assignment:[1,2],first:2,last:1
  }])
})

test('A full night blocks every option even with flexible assignments',()=>{
  const j=job([['A',1,2,1,1,[1,2]],['B',1,2,2,1,[1,2]]])
  assert.deepEqual(solve(j).options,[null,null])
})

test('A crossing booking cannot change rooms with the guest',()=>{
  const j=job([['A',1,3,1,1,[1,2]]])
  const [same,split]=solve(j).options
  assert.equal(same.first,2)
  assert.equal(split,null)
})

test('A relocated crossing booking is charged once in each split plan',()=>{
  const j=job([['A',1,3,1,9,[1,3,4]]],[1,3,[1,2]],4)
  const o=solve(j).options[1]
  assert.equal(o.cost,9)
  assert.equal(o.changes,1)
  assert.equal(o.count,'4')
  assert.deepEqual(o.must,[0])
  assert.deepEqual(o.may,[0])
  assert.ok([3,4].includes(o.assignment[0]))
})

test('Independent left and right multiplicities multiply at a cut',()=>{
  const j=job([
    ['A',1,2,1,1,[1,3,4]],['B',2,3,2,1,[2,3,4,5]],
    ['C',1,2,2,1,[2]],['D',2,3,1,1,[1]]
  ],[1,3,[1,2]],5)
  const [same,o]=solve(j).options
  assert.equal(same,null)
  assert.equal(o.count,'6')
  assert.deepEqual(o.must,[0,1])
  assert.deepEqual(o.may,[0,1])
})

test('Check-in and checkout reuse the same home slot with no conflict',()=>{
  const j=job([['A',1,2,1,1,[1]],['a',3,4,1,1,[1]]],[2,3,[1]],2,3)
  assert.equal(compare(j).direct,true)
  assert.equal(solve(j).options[0].cost,0)
})

test('Assignments must remain feasible outside the requested nights',()=>{
  const j=job([['A',1,3,1,1,[1,2]],['B',1,2,2,1,[2]]],[2,3,[1]])
  assert.equal(compare(j).local,null)
  assert.equal(solve(j).options[0],null)
})

const tradeoff=w=>job([
  ['A',1,2,1,1,[1,3]],['B',1,2,2,w,[2,4]],['C',1,2,3,1,[3,4]]
],[1,2,[1,2]],4)
test('Equal weights favour fewer edits',()=>{
  const o=solve(tradeoff(2)).options[0]
  assert.equal(o.count,'1')
  assert.equal(o.cost,2)
  assert.deepEqual(o.must,[1])
  assert.deepEqual(o.may,[1])
  assert.deepEqual(o.assignment,[1,4,3])
})

test('Two low-weight edits can beat one direct relocation',()=>{
  const j=tradeoff(3)
  assert.equal(compare(j).nightly,false)
  assert.equal(compare(j).local.cost,3)
  const o=solve(j).options[0]
  assert.equal(o.cost,2)
  assert.deepEqual(o.must,[0,2])
  assert.deepEqual(o.assignment,[3,2,4])
})

test('The lodge has two optimal change sets and one zero-edit switch date',()=>{
  const {options}=solve(lodge)
  assert.deepEqual(compare(lodge),{nightly:true,direct:false,local:null})
  assert.deepEqual(options.map(o=>o.cost),[4,4,4,4,0,10,10,10])
  assert.deepEqual(options[0].must,[0])
  assert.deepEqual(options[0].may,[0,2,4])
  assert.equal(options[0].count,'2')
  assert.equal(options[4].changes,0)
})

test('Exact multiplicity for 42 independent choices of five rooms',()=>{
  const stays=Array.from({length:42},(_,i)=>['S'+i,i+1,i+2,1,999,[1,2,3,4,5,6]])
  const [same,...splits]=solve(job(stays,[1,43,[1]],6,42)).options
  assert.equal(same.count,String(5n**42n))
  assert.equal(same.cost,41958)
  assert.equal(same.changes,42)
  assert.deepEqual(same.must,[...stays.keys()])
  assert.deepEqual(splits,Array(41).fill(null))
})

test('Forced chains set all 120 bits and exercise the last packed room',()=>{
  const stays=Array.from({length:120},(_,i)=>{
    const room=1+i%3,d=1+Math.floor(i/3)
    return ['S'+i,d,d+1,room,999,[room,room+1]]
  })
  const o=solve(job(stays,[1,41,[1]],4,40)).options[0]
  assert.equal(o.count,'1')
  assert.equal(o.changes,120)
  assert.equal(o.cost,119880)
  assert.deepEqual(o.must,[...stays.keys()])
  assert.deepEqual(o.may,o.must)
  assert.deepEqual(o.assignment,stays.map(row=>row[3]+1))
})

test('Report remains reproducible and independent of later input edits',()=>{
  const j=structuredClone(lodge)
  const report=solve(j)
  assert.deepEqual(j,lodge)
  assert.deepEqual(report,solve(j))
  j.stays[0][5].pop()
  assert.deepEqual(report.job,lodge)
})

test('Reject malformed dimensions, dates, domains and overlapping home rooms',()=>{
  for(const bad of [
    null,{...job(),extra:1},{...job(),rooms:7},{...job(),rooms:true},
    {...job(),nights:43},{...job(),nights:0},{...job(),stays:{}},
    job(Array(121).fill(['A',1,2,1,1,[1]])),
    job([],[2,2,[1]]),job([],[1,4,[1]]),job([],[1.5,3,[1]]),
    job([],[1,3,[]]),job([],[1,3,[2,1]]),job([],[1,3,[1,1]]),
    job([],[1,3,[3]]),job([],[1,3,['1']]),
    job([['A',1,3,1,1,[1]],['B',2,3,1,1,[1,2]]]),
    job([['A',1,2,1,1,[1]],['A',2,3,2,1,[2]]]),
    job([['A',1,3,1,1,[2]]]),job([['A',1,2,1,0,[1]]]),
    job([['A',1,2,1,1000,[1]]]),job([['A',1,2,1,1]]),
    job([['A',0,2,1,1,[1]]]),job([['A',1,2,1,1.1,[1]]])
  ])assert.throws(()=>validate(bad),JSON.stringify(bad))
})

test('Unsafe identifiers cannot reach a staff CSV',()=>{
  for(const id of ['=2+3','+cmd','-cmd','@cmd','A,B','A\nB','A B','123','X'.repeat(13)])
    assert.throws(()=>solve(job([[id,1,2,1,1,[1]]])),/id 1/)
})

test('Reject duplicate keys, escapes and ambiguous number tokens',()=>{
  const raw=JSON.stringify(blocked)
  assert.deepEqual(parse(' \t'+raw+'\r\n'),blocked)
  for(const bad of [raw.replace('{','{"rooms":2,'),raw.replace('"A"','"\\u0041"'),
    raw.replace(':2',':2e0'),raw.replace(':2',':2.0000000000000001')])
    assert.throws(()=>parse(bad))
})

test('CSV follows selected boundaries and requires a feasible index',()=>{
  const r=solve(blocked)
  assert.deepEqual(csv(r,1).split('\r\n').slice(1),[
    'existing,A,1,2,1,1,1,locked','existing,B,2,3,2,2,1,locked',
    'request,,1,2,,2,,','request,,2,3,,1,,',''
  ])
  for(const i of [0,-1,1.2,'1',2])assert.throws(()=>csv(r,i))
  const rows=csv(solve(lodge),0).trim().split('\r\n')
  assert.deepEqual(rows.slice(1,6).map(row=>row.split(',').at(-1)),
    ['always','never','sometimes','never','sometimes'])
})

function cli(...args){
  return spawnSync(process.execPath,['cli.mjs',...args],{encoding:'utf8',cwd:import.meta.dirname})
}
test('CLI replays the demo and verifies the stored report',()=>{
  assert.match(cli('demo').stdout,/Switch before night 6 rooms 2→1, cost 0/)
  assert.equal(cli('plan',example).stdout,read('evidence/plan.json'))
  assert.equal(cli('csv',example,'4').stdout,csv(solve(lodge),4))
  const valid=cli('verify',example,'evidence/plan.json')
  assert.equal(valid.status,0)
  assert.equal(valid.stdout,'Verified\n')
})

test('CLI detects a plausible but incorrect count',()=>{
  const result=cli('verify',example,'evidence/damaged.json')
  assert.equal(result.status,1)
  assert.match(result.stderr,/Report mismatch/)
  assert.equal(result.stdout,'')
})

test('CLI rejects invalid usage and indices without emitting a partial schedule',()=>{
  for(const args of [[],['plan',example,'extra'],['demo','x'],['verify',example],
    ['plan','.'],['plan','LICENSE'],['csv',example,'01'],['csv',example,'8']]){
    const result=cli(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
    assert.ok(result.stderr.trim())
  }
})
