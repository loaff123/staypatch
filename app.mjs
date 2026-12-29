import {solve} from './core.mjs'
import {compare} from './baselines.mjs'
import {parse,csv} from './formats.mjs'

const $=id=>document.getElementById(id)
const set=(id,value)=>$(id).textContent=value
const t=(en,cn)=>zh?cn:en
const node=(tag,text='',cls='')=>{
  const e=document.createElement(tag)
  e.className=cls
  e.textContent=text
  return e
}
let zh=false,sample,result,k=0,original=false,failed=false

function render(){
  document.documentElement.lang=zh?'zh-Hans':'en'
  for(const e of document.querySelectorAll('[data-t]'))e.textContent=t(...e.dataset.t.split('|'))
  set('lang',t('简体中文','English'))
  if(failed)set('error',t('Example unavailable. Edit stays to start.','示例无法载入，请编辑预订开始。'))
  if(!result)return
  $('results').hidden=false
  const {job,options}=result
  const [a,b,list]=job.request
  set('source',(result.job===sample?t('Example · Pine Lodge','示例 · 松林旅舍'):t('Your calendar','自定义日历'))+
    t('   /   '+job.rooms+' rooms · '+job.nights+' nights','   /   '+job.rooms+' 间房 · '+job.nights+' 晚'))
  set('title',t('Find a room for '+(b-a)+' night'+(b-a>1?'s':''),'安排 '+(b-a)+' 晚住宿'))
  const now=compare(job)
  const direct=now.direct?t('One room is already free.','已有全程空房。'):now.nightly?
    t('A room is free each night, but the rooms vary.','逐晚有空房，无法直接全程同房。'):
    t('Some nights have no eligible vacancy.','部分晚上没有符合要求的空房。')
  set('context',t('Arrival '+a+' · Checkout '+b+' · Eligible rooms ','到店 '+a+' · 退房 '+b+' · 可用房号 ')+list.join(', ')+'  —  '+direct)
  const best=options.reduce((j,o,i)=>o&&i&&(j<0||o.cost<options[j].cost||
    (o.cost===options[j].cost&&o.changes<options[j].changes))?i:j,-1)
  $('best').hidden=best<0
  if(best>0){
    set('best',t('Best switch · Night '+(a+best)+' →','最低成本换房 · 第 '+(a+best)+' 晚 →'))
    $('best').onclick=()=>$('choices').children[best].click()
  }
  $('choices').replaceChildren()
  options.forEach((o,i)=>{
    const btn=node('button')
    btn.append(node('span',i?t('Night '+(a+i),'第 '+(a+i)+' 晚'):t('One room','全程同房')),
      node('b',o?t(o.cost+' pts',o.cost+' 分'):t('No fit','无解')))
    btn.onclick=()=>{
      k=i
      original=false
      update()
      btn.focus()
    }
    $('choices').append(btn)
  })
  update()
}
function update(){
  const {job,options}=result
  const [a,b,list]=job.request
  const o=options[k]
  Array.from($('choices').children).forEach((btn,i)=>btn.setAttribute('aria-pressed',k===i))
  $('csv').disabled=$('after').disabled=!o
  $('csv').dataset.index=k
  $('before').setAttribute('aria-pressed',original||!o)
  $('after').setAttribute('aria-pressed',!original&&!!o)
  calendar(original?null:o)
  $('solution').hidden=!o
  $('empty').hidden=!!o
  set('plan',k?t('Switch before night '+(a+k),'第 '+(a+k)+' 晚前换房'):t('One room throughout','全程同房'))
  if(!o){
    const full=Array.from({length:b-a},(_,i)=>a+i).find(n=>job.stays.filter(([,s,e])=>s<=n&&n<e).length===job.rooms)
    const intervals=k?[[a,a+k],[a+k,b]]:[[a,b]]
    let reason=''
    for(const [s,e] of intervals){
      const locks=list.map(r=>job.stays.find(([,u,v,home,,allowed])=>
        home===r&&allowed.length===1&&u<e&&s<v))
      if(locks.every(Boolean)){
        const ids=locks.map(([id,,,r])=>r+' ('+id+')').join(', ')
        reason=t('No room covers nights '+s+'–'+(e-1)+'. Locks by room · ',
          '没有一间房可覆盖第 '+s+' 至 '+(e-1)+' 晚。锁定房号及预订 · ')+ids
        break
      }
    }
    set('empty',full?t('All rooms occupied on night '+full+'.','第 '+full+' 晚全部住满。'):
      k&&list.length===1?t('Switching requires two eligible rooms.','换房需要至少两个可用房号。'):
      reason||t('No assignment meets all dates and room restrictions for this option. Showing the original calendar.','日期和房间限制下此项无解。当前显示原排房。'))
    return
  }
  set('value',o.cost)
  set('edits',o.changes)
  const moves=$('moves')
  moves.replaceChildren()
  function line(id,rooms){
    const row=node('div','','move')
    row.append(node('span',id),node('b',rooms))
    moves.append(row)
  }
  line(t('New guest','新客'),t('Room ','房号 ')+o.first+(k?' → '+o.last:''))
  job.stays.forEach(([id,,,r],i)=>{
    if(o.assignment[i]!==r)line(id,r+' → '+o.assignment[i])
  })
  set('count',t(o.count+' optimal plan'+(o.count==='1'?'':'s'),o.count+' 种最优方案'))
  const names=ids=>ids.map(i=>job.stays[i][0]).join(', ')||'—'
  set('required',t('All optima change · ','所有最优方案必调 · ')+names(o.must))
  set('possible',t('Some optima change · ','部分最优方案调整 · ')+names(o.may.filter(i=>!o.must.includes(i))))
}
function calendar(o){
  const {rooms,nights,request:[a,b,list],stays}=result.job
  const board=$('board')
  board.replaceChildren()
  $('frame').setAttribute('aria-label',t('Room calendar by night','逐晚房态'))
  board.setAttribute('aria-label',t('Nights by room','各房间住宿晚数'))
  const head=board.createTHead().insertRow()
  head.append(node('th',t('Room','房号')))
  for(let n=1;n<=nights;n++)head.append(node('th',n,n>=a&&n<b?'active':''))
  const rows=board.createTBody()
  const blocks=stays.map(([id,s,e,r,w,allowed],i)=>{
    const room=o?o.assignment[i]:r
    return {id,s,e,room,w,allowed,cls:allowed.length===1?'lock':room===r?'same':'change'}
  })
  if(o){
    blocks.push({s:a,e:k?a+k:b,room:o.first,id:'@',cls:'guest',allowed:list})
    if(k)blocks.push({s:a+k,e:b,room:o.last,id:'@',cls:'guest',allowed:list})
  }
  set('detail',t('Scroll across nights. Select a booking for its details.','可横向滚动查看其他晚。选择预订查看详情。'))
  for(let r=1;r<=rooms;r++){
    const row=rows.insertRow(),h=node('th',r)
    h.scope='row'
    row.append(h)
    const events=blocks.filter(x=>x.room===r)
    for(let n=1;n<=nights;){
      const cell=row.insertCell()
      const event=events.find(x=>x.s===n)
      if(!event){n++;continue}
      const {id,s,e,w,allowed,cls}=event
      cell.colSpan=e-s
      cell.dataset.id=id
      cell.dataset.room=r
      const name=id==='@'?t('+ New','+ 新客'):id
      const label=name+t(' · Room ',' · 房号 ')+r+t(' · In ',' · 到店 ')+s+t(' · Out ',' · 退房 ')+e+
        t(' · Eligible ',' · 可用 ')+allowed.join(', ')+(w?t(' · Weight ',' · 权重 ')+w:'')+
        ({lock:t(' · Locked',' · 锁定'),change:t(' · Reassigned',' · 已调整')}[cls]||'')
      const btn=node('button','',cls)
      btn.append(node('span',(cls==='lock'?'◆ ':'')+name))
      btn.title=label
      btn.setAttribute('aria-label',label)
      btn.onclick=()=>set('detail',label)
      cell.append(btn)
      n=e
    }
  }
}
function apply(job,isSample=false){
  result=solve(job)
  if(isSample)sample=result.job
  k=0
  original=false
  render()
}
$('lang').onclick=()=>{zh=!zh;render()}
$('before').onclick=()=>{original=true;update()}
$('after').onclick=()=>{original=false;update()}
$('help').onclick=()=>$('guide').showModal()
$('reset').onclick=()=>apply(sample,true)
$('edit').onclick=()=>{
  if(result){
    const {rooms,nights,request,stays}=result.job
    const line=row=>[...row.slice(0,-1),row.at(-1).join('')].join(',')
    $('rooms').value=rooms
    $('nights').value=nights
    $('request').value=line(request)
    $('copy').value=stays.map(line).join('\n')
  }
  set('invalid','')
  $('editor').showModal()
}
$('cancel').onclick=()=>$('editor').close()
$('form').onsubmit=e=>{
  e.preventDefault()
  const number=x=>/^[1-9][0-9]*$/.test(x)?Number(x):NaN
  function fields(line,stay){
    const parts=line.split(',').map(x=>x.trim())
    const list=[...parts.pop()].map(number)
    const id=stay?[parts.shift()]:[]
    return [...id,...parts.map(number),list]
  }
  if($('copy').value.length>10000||$('request').value.length>80){
    set('invalid',t('Input too long. Use up to 10,000 characters for stays and 80 for the request.','输入过长。预订限一万字符，新预订限 80 字符。'))
    return
  }
  try{
    apply({rooms:number($('rooms').value),nights:number($('nights').value),
      stays:$('copy').value.trim()?$('copy').value.trim().split('\n').map(row=>fields(row,true)):[],
      request:fields($('request').value,false)})
    $('editor').close()
  }catch(err){
    const [code,row]=err.message.split(' ')
    const msg={
      size:t('Check room and night counts.','检查房间数和晚数。'),
      request:t('Check the new stay dates and eligible rooms.','检查新预订日期和可用房号。'),
      length:t('Use at most 120 bookings.','最多 120 笔预订。'),
      row:t('Check dates, room, weight and eligible rooms.','检查日期、房号、权重与可用房号。'),
      id:t('Use a unique valid booking code.','代号格式错误或重复。'),
      overlap:t('Room already occupied.','原房间已占用。')
    }
    set('invalid',(row?t('Row '+row+' · ','第 '+row+' 行 · '):'')+(msg[code]||t('Cannot solve.','计算失败。')))
  }
}
function download(name,raw){
  const a=node('a')
  a.download='staypatch-'+name
  a.href=URL.createObjectURL(new Blob([raw],{type:name.endsWith('csv')?'text/csv':'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('input').onclick=()=>download('input.json',JSON.stringify(result.job)+'\n')
$('report').onclick=()=>download('report.json',JSON.stringify(result)+'\n')
$('csv').onclick=()=>download('plan-'+k+'.csv',csv(result,k))
render()
fetch('./examples/lodge.json').then(r=>{
  if(!r.ok)throw Error()
  return r.text()
}).then(raw=>{
  sample=parse(raw)
  if(!result)apply(sample,true)
  $('reset').disabled=false
}).catch(()=>{failed=true;render()})
