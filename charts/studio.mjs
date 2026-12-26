import {validate as validateProject} from './project.mjs'
import {parseText,readFile} from './import.mjs'
import {recommendVideo,examples} from './films.mjs'
import {filmProject,editions} from './prints/edition.mjs'
import {createRenderer} from './draw.mjs'
import {samples as originals} from './samples.mjs'
import {serviceHistory} from './prints/service-history.mjs'
const samples=[...originals,serviceHistory,...examples]
import {narrator,timeline,bubbleClock} from './events.mjs'

const $ = query => document.querySelector(query)
const all = query => [...document.querySelectorAll(query)]
const node = (tag,value='') => {
  const el=document.createElement(tag)
  el.textContent=value
  return el
}
const paths={
  'sector-swarm':'M3 4v16m6-16v16m6-16v16M1 12h4M7 8h4m2 7h4M21 4v16m-2-10h4',
  'single-swarm':'M12 2v20M8 6h8M5 10h14M3 14h18M8 18h8',
  'connected-scatter':'M4 15l5-9 11 4-6 10-6-5M9 4a2 2 0 1 0 0 .01M20 8a2 2 0 1 0 0 .01',
  'activity-swarm':'M2 7a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 17a5 5 0 1 0 10 0 5 5 0 1 0-10 0M6 15v4h4M18 9V5h-4',
  'geo-bubbles':'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 2c-6 5-6 15 0 20m0-20c6 5 6 15 0 20M2 12h20M15 10a3 3 0 1 0 0-.01',
  'population-pyramid':'M12 3v18M9 5h6M6 9h12M3 13h18M5 17h14M6 21h12',
  'spread-area':'M2 12h20M2 12l5-8 6 8 5 8 4-8',
  'rate-paths':'M2 6h6v4h6v6h8M8 6l11 3M14 10l8 3M2 6l9 14',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17h.01',
  down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload:'M12 16V3m-6 6 6-6 6 6M3 14v6h18v-6',
  paste:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
  edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  sliders:'M3 6h3m4 0h11M3 17h11m4 0h3M6 3h4v6H6zM14 14h4v6h-4z',
  play:'M6 4v16l14-8z',pause:'M8 5v14M16 5v14',
  replay:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7',
  'ranked-bars':'M3 5h18M3 10h14M3 15h8M3 20h5',
  'vertical-bars':'M5 20V10M10 20V4M15 20V7M20 20v-6',
  'line-story':'M2 16l6-7 5 4 8-10M2 20l6-4 6 2 7-7',
  'stacked-area':'M2 13l5-5 7 3 8-9v19H2zM2 17l6-4 6 3 8-7',
  'area-overlap':'M2 21V12l5-6 7 8 8-5v12zM2 19l10-9 4 1 6-7',
  'donut-race':'M12 2a10 10 0 1 0 10 10H16a4 4 0 1 1-4-4zM16 3q4 1 5 5h-5z',
  'scatter-trails':'M2 19l7-5 4 2 6-5M7 8a3 3 0 1 1 0-.01M19 9a4 4 0 1 1 0-.01M11 18a2 2 0 1 1 0-.01',
  'curve-trails':'M2 18Q7 3 22 5M2 21Q6 9 22 13',
  'flow-network':'M2 3v18M22 3v18M2 6c11 0 9 11 20 11M2 15c11 0 9-9 20-9',
  'force-clusters':'M8 9a4 4 0 1 1 0-.01M19 17a5 5 0 1 1 0-.01M19 6a2 2 0 1 1 0-.01'
}
function icon(el,name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[name]||(editions.has(name)?paths.play:paths.save))
  path.setAttribute('fill',name==='play'?'currentColor':'none')
  path.setAttribute('stroke','currentColor')
  path.setAttribute('stroke-linecap','round')
  path.setAttribute('stroke-linejoin','round')
  path.setAttribute('stroke-width',['ranked-bars','vertical-bars','pause'].includes(name)?3:1.7)
  svg.append(path);el.replaceChildren(svg)
  return el
}
all('i[data-icon]').forEach(el=>icon(el,el.dataset.icon))
const canvas=$('#preview'),ctx=canvas.getContext('2d',{alpha:false})
const url='/api/chart-render'
let table,sample,report,overrides={},project,draw,progress=.67,playing=false,animation
let theme='midnight',authorized=false,request,custom={},savedURL,raceOptions={}
const racing=p=>p && !p.options?.ordered && ['ranked-bars','vertical-bars'].includes(p.templateId)
const fields=['title','subtitle','source']
const time=f=>'00:'+String(Math.floor(f)).padStart(2,'0')
const roleNames={time:'时间 / 发布日',entity:'对象',value:'指标 / 预期',x:'横轴 / 经度',y:'纵轴 / 纬度',size:'气泡面积',group:'分组',source:'来源',target:'去向',horizon:'目标日',actual:'实际值'}
const scatter=id=>['scatter-trails','connected-scatter'].includes(id)
const canFocus=id=>scatter(id)||['sector-swarm','single-swarm','geo-bubbles','force-clusters'].includes(id)
const canMark=id=>(canFocus(id)&&id!=='force-clusters')||['line-story','spread-area','curve-trails'].includes(id)
const hasStory=id=>canMark(id)||['rate-paths','population-pyramid','activity-swarm','force-clusters'].includes(id)
const atEvent=(id,ratio)=>id==='line-story' ? .035+.895*ratio+.000001 : .06+.84*ratio+.000001
function chapters(){
  const select=$('#events')
  $('#chapters').hidden=true
  if(draw?.story){
    const {list,series}=draw.story
    if(!list.length)return
    select.replaceChildren(new Option((series?'查看关键变化':'查看讲解步骤')+' · '+list.length+' 处',''))
    for(const entry of list){
      const stamp=(entry.p*project.duration).toFixed(1)+' 秒'
      const text=[stamp,entry.time,entry.description].filter(Boolean).join('　')
      select.add(new Option(text,String(entry.p)))
    }
    $('#chapters').hidden=false
    return
  }
  if(!project||!canMark(project.templateId))return
  const notes=narrator(project),{times}=timeline(project.data),last=times.length-1
  const clock=project.templateId==='scatter-trails'?bubbleClock(times):null
  if(!notes.list.length)return
  select.replaceChildren(new Option('跳转到关键事件 · '+notes.captions.size+' 条',''))
  for(const [index,caption] of notes.captions){
    select.add(new Option(caption,String(clock?clock.progress(index):atEvent(project.templateId,index/last))))
  }
  $('#chapters').hidden=false
}
$('#events').onchange=e=>{
  if(!e.target.value)return
  stop();progress=Number(e.target.value);paint()
  if(!draw.story)e.target.selectedIndex=0
}

function status(msg,download=false){
  $('#status').hidden=!msg
  $('#status span').textContent=msg
  $('#again').hidden=!download
  $('#status button').textContent=request?'取消':'×'
}
$('#status button').onclick=()=>{request?.abort();status('')}
function stop(){
  playing=false;cancelAnimationFrame(animation)
  icon($('#play i'),'play');$('#play').ariaLabel='播放'
}
function paint(){
  if(!project)return
  draw(ctx,progress)
  $('#elapsed').textContent=time(progress*project.duration)
  $('#end').textContent=time(project.duration)
  $('#seek').value=progress*1000
  if(draw.story?.list.length){
    const {list,series,at}=draw.story
    const selected=series?list.indexOf(at(progress).event):list.findIndex(d=>Math.abs(progress-d.p)<.001)
    if($('#events').selectedIndex!==selected+1)$('#events').selectedIndex=selected+1
  }
}
function play(){
  if(!project)return
  stop()
  if(progress>=1)progress=0
  playing=true;icon($('#play i'),'pause');$('#play').ariaLabel='暂停'
  const start=performance.now()-progress*project.duration*1000
  let prev=-1
  const period=1000/30
  function frame(now){
    const frameIndex=Math.floor((now-start)/period)
    if(frameIndex!==prev||now-start>=project.duration*1000){
      progress=Math.max(0,Math.min(1,(now-start)/1000/project.duration))
      paint();prev=frameIndex
    }
    if(progress===1)stop()
    else animation=requestAnimationFrame(frame)
  }
  animation=requestAnimationFrame(frame)
}
canvas.onclick=$('#play').onclick=()=>playing?stop():play()
$('#replay').onclick=()=>{progress=0;play()}
$('#seek').oninput=e=>{stop();progress=e.target.value/1000;paint()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
reducedMotion.addEventListener('change',e=>{if(e.matches)stop()})

function refresh(){
  const disabled=!project
  $('#chapters').hidden=true
  $('#empty').hidden=!disabled;canvas.hidden=disabled
  $('#export').disabled=disabled||!!request
  all('#stage button,#stage input,#stage select').forEach(el=>el.disabled=disabled)
  if(!project)return
  const aspect=$('#aspect').value
  const duration=Math.max(4,Math.min(45,Math.round(Number($('#duration').value)||8)))
  $('#duration').value=duration
  Object.assign(project,{aspect,duration,theme},custom)
  all('[data-theme]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.theme===theme))
  const wide=aspect==='16:9',tall=aspect==='9:16'
  canvas.width=wide?1280:720;canvas.height=tall?1280:720
  $('#spec').textContent=(wide?1920:1080)+' × '+(tall?1920:1080)+' · 30 fps'
  draw=createRenderer(project)
  chapters()
  paint()
}
all('[data-theme]').forEach(btn=>btn.onclick=()=>{theme=btn.dataset.theme;refresh()})
$('#aspect').onchange=refresh
$('#duration').onchange=()=>{stop();refresh()}

function choose(index){
  stop()
  const choice=report.choices[index]
  project=choice?{...choice.project,options:{...choice.project.options}}:null
  if(sample&&project&&index!==0&&custom.title===sample.title){
    custom={source:sample.source}
  }
  if(sample&&index===0&&!custom.title&&!Object.keys(overrides).length)
    custom={title:sample.title,subtitle:sample.subtitle,source:sample.source}
  if(racing(project))project.options={...project.options,...raceOptions}
  all('.choice').forEach((btn,k)=>btn.setAttribute('aria-pressed',k===index))
  refresh()
}
function analyze(rows,example,changes={},restore=null,preferred=example?.film||example?.demo){
  const result=recommendVideo(rows,changes,restore?.templateId||preferred)
  if(restore){
    result.choices=[{id:restore.templateId,title:'保存的图表',reason:'使用保存时的字段与图型。',project:restore},
      ...result.choices.filter(x=>x.id!==restore.templateId)]
    result.warnings=[]
  }
  report=result;table=rows;sample=example;overrides=changes
  const {rowCount,entityCount,timeCount}=report.summary
  $('#summary').textContent=[rowCount+' 行',report.columns.length+' 列',timeCount&&timeCount+' 期',entityCount&&entityCount+' 个对象'].filter(Boolean).join('   ·   ')
  $('#warning').hidden=!report.warnings.length
  $('#warning').textContent=report.warnings.join(' ')
  $('#count').textContent=report.choices.length+' 种匹配'
  $('#choices').replaceChildren()
  report.choices.forEach(({id,title,reason},k)=>{
    const btn=node('button'),body=node('span'),heading=node('strong',title)
    btn.className='choice'
    if(k===0)heading.append(node('em',restore?'当前':'首选'))
    body.append(heading,node('small',reason))
    btn.append(icon(node('i'),id),body)
    btn.onclick=()=>{
      choose(k)
      if(matchMedia('(max-width:820px)').matches)$('#stage').scrollIntoView()
      if(!reducedMotion.matches){progress=0;play()}
    }
    $('#choices').append(btn)
  })
  if(!report.choices.length)$('#choices').append(node('p','请点「字段」调整对应列后重试。'))
  $('#sample').value=String(samples.indexOf(example))
  $('#sampleCSV').hidden=!example
  const address=new URL(location.href)
  if(example)address.searchParams.set('demo',example.demo)
  else address.searchParams.delete('demo')
  if(location.href!==address.href)history.replaceState(null,'',address)
  custom={}
  raceOptions=racing(restore)?{marker:restore.options.marker||'none'}:{}
  if(racing(restore)&&restore.options.focusEntity)raceOptions.focusEntity=restore.options.focusEntity
  const copy=restore||(!Object.keys(changes).length&&example)
  if(copy)for(const key of fields)if(typeof copy[key]==='string')custom[key]=copy[key]
  if(restore){
    if(['midnight','paper','forest'].includes(restore.theme))theme=restore.theme
    if(['16:9','9:16','1:1'].includes(restore.aspect))$('#aspect').value=restore.aspect
  }
  $('#duration').value=restore?.duration||example?.duration||report.choices[0]?.project.duration||8
  const steps=report.summary.timeCount-1
  progress=steps>0 ? (racing(report.choices[0]?.project)||hasStory(report.choices[0]?.id) ? atEvent(report.choices[0]?.id,Math.round(.76*steps)/steps) :
    .035+.895*Math.round(.7*steps)/steps) : .70
  if(report.choices[0]?.id==='scatter-trails')progress=.88
  if(report.choices[0]?.id==='force-clusters')progress=.94
  choose(0)
  if(project&&draw.story?.series&&draw.story.list.length){
    const beats=draw.story.list
    progress=beats[Math.floor(beats.length*.6)].p
    paint()
  }
  if(!request)status('')
}
const sampleSelect=$('#sample')
sampleSelect.add(new Option('我的数据','-1'));sampleSelect.options[0].disabled=true
const filmGroup=node('optgroup')
filmGroup.label='图解视频 · 36 种'
samples.forEach((example,k)=>{
  const option=new Option('示例 · '+example.name,String(k))
  if(example.film||editions.has(example.demo))filmGroup.append(option)
  else sampleSelect.add(option)
})
sampleSelect.append(filmGroup)
sampleSelect.onchange=()=>{const s=samples[+sampleSelect.value];analyze(s.rows,s)}
$('#sampleCSV').onclick=()=>{
  if(!sample)return
  const csv=sample.rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')
  download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),sample.demo+'.csv')
}
function loadProject(input){
  const saved=JSON.parse(input)
  if(saved?.version!==1||!Array.isArray(saved.data)||!saved.data.length||saved.data.length>5000)
    throw Error('请导入保存过的项目，或使用 JSON 数组。')
  const rows=parseText(JSON.stringify(saved.data))
  const clean=validateProject(saved)
  analyze(rows,null,{},clean)
}
function loadText(input){
  if(input.trimStart().startsWith('{'))loadProject(input)
  else analyze(parseText(input),null)
}
async function openFile(file){
  if(!file)return
  try{
    if(file.size<=5242880 && /\.json$/i.test(file.name))loadText(await file.text())
    else analyze(await readFile(file),null)
    sampleSelect.options[0].textContent=file.name
  }catch(e){status(e.message)}
}
$('#file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
const drop=$('#drop')
drop.onclick=()=>$('#file').click()
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
drop.ondragleave=()=>drop.classList.remove('over')
drop.ondrop=e=>{e.preventDefault();drop.ondragleave();openFile(e.dataTransfer.files[0])}
function show(id){
  stop()
  const dialog=$(id)
  if(dialog.querySelector('.alert'))dialog.querySelector('.alert').hidden=true
  dialog.showModal()
}
for(const close of all('.close'))close.onclick=()=>close.closest('dialog').close()
$('#paste').onclick=()=>show('#pasteBox')
$('#pasteBox form').onsubmit=e=>{
  e.preventDefault()
  try{
    loadText($('#pasteBox textarea').value)
    sampleSelect.options[0].textContent='粘贴的数据'
    $('#pasteBox').close()
    $('#pasteBox textarea').value=''
  }catch(error){
    $('#pasteBox .alert').textContent=error.message
    $('#pasteBox .alert').hidden=false
  }
}
$('#fields').onclick=()=>{
  const {columns,mapping}=report
  const rows=Array.isArray(table[0])?table.slice(1,6):table.slice(0,5).map(row=>columns.map(col=>row[col]))
  $('#table').replaceChildren()
  ;[columns,...rows].forEach((r,k)=>{
    const tr=node('tr')
    for(const v of r)tr.append(node(k?'td':'th',v??''))
    $('#table').append(tr)
  })
  $('#series').textContent=mapping.series.length?'自动展开序列：'+mapping.series.join('、'):''
  $('#roles').replaceChildren()
  for(const [key,label] of Object.entries(roleNames)){
    const field=node('label',label),select=node('select')
    select.name=key
    select.add(new Option('未选择',''))
    for(const col of columns)select.add(new Option(col,col))
    select.value=mapping[key]
    field.append(select);$('#roles').append(field)
  }
  show('#mapping')
}
$('#reset').onclick=()=>{analyze(table,sample);$('#mapping').close()}
$('#mapping form').onsubmit=e=>{
  e.preventDefault()
  const changes={...overrides}
  for(const select of all('#roles select'))if(select.value!==report.mapping[select.name])changes[select.name]=select.value
  analyze(table,sample,changes)
  $('#mapping').close()
}
$('#edit').onclick=()=>{
  const {templateId:id,options:o}=project
  $('#race-settings').hidden=!(racing(project)||canFocus(id))
  $('#car').hidden=!racing(project)
  if(!$('#race-settings').hidden){
    const focus=$('#focus')
    focus.replaceChildren(new Option(racing(project)?'自动跟踪最后一期的第一名':'自动选择',''))
    for(const name of new Set(project.data.map(d=>d.entity)))focus.add(new Option(name,name))
    focus.value=project.options.focusEntity||''
    $('#marker').value=project.options.marker||'none'
  }
  $('#story-settings').hidden=!(hasStory(id)||editions.has(id))
  $('#narrate').value=o.narrate===false?'no':'yes'
  $('#threshold-field').hidden=!canMark(id)
  $('#threshold').disabled=!canMark(id)
  $('#threshold').value=o.threshold??''
  $('#threshold').min=id==='geo-bubbles'?'0':'-1e100'
  $('#threshold').max='1e100'
  $('#threshold').placeholder=scatter(id)?'选填，按纵轴':id==='geo-bubbles'?'选填，按面积指标':id==='spread-area'?'默认 0':'选填，单位同原表'
  $('#scale-field').hidden=!scatter(id)
  $('#scale').options[1].disabled=project.data.some(d=>d.x<=0)
  $('#scale').value=o.xScale||'linear'
  fields.forEach(k=>$('#'+k).value=project[k])
  show('#copy')
}
$('#copy form').onsubmit=e=>{
  e.preventDefault();fields.forEach(k=>custom[k]=$('#'+k).value.trim())
  if(racing(project)){
    raceOptions={marker:$('#marker').value}
    if($('#focus').value)raceOptions.focusEntity=$('#focus').value
    delete project.options.focusEntity
    Object.assign(project.options,raceOptions)
  }
  const {templateId:id,options:o}=project
  if(hasStory(id)||editions.has(id)){
    o.narrate=$('#narrate').value==='yes'
    if(canFocus(id)){
      if($('#focus').value)o.focusEntity=$('#focus').value
      else delete o.focusEntity
    }
    if(canMark(id)){
      if($('#threshold').value!=='')o.threshold=$('#threshold').valueAsNumber
      else delete o.threshold
    }
    if(scatter(id))o.xScale=$('#scale').value
    report.choices.find(c=>c.id===id).project.options={...o}
  }
  refresh();$('#copy').close()
}
function download(file,name,video=false){
  const a=node('a')
  a.download=name;a.href=URL.createObjectURL(file);a.click()
  if(video){
    if(savedURL)URL.revokeObjectURL(savedURL)
    savedURL=a.href;$('#again').href=a.href;$('#again').download=name
  }else setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
const filename=()=>project.title.replace(/[\\/:*?"<>|]/g,'-').slice(0,64)||'eco-chart'
$('#save').onclick=()=>download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),filename()+'.json')
$('#help').onclick=()=>{$('#logout').hidden=!authorized;show('#guide')}
$('#logout').onclick=async()=>{
  try{
    if(!(await fetch(url,{method:'DELETE'})).ok)throw Error()
    authorized=false;$('#guide').close();status('已退出云端导出授权。')
  }catch{status('退出失败，请重试。');$('#guide').close()}
}
async function encode(key){
  if(request||!project)return
  stop()
  const file=filename()+'.mp4',headers={'Content-Type':'application/json'}
  if(key)headers.Authorization='Bearer '+key
  request=new AbortController()
  $('#export').disabled=true
  $('#export span').textContent='生成中'
  const start=Date.now()
  const message=()=>status('云端正在生成 '+file+' · '+Math.floor((Date.now()-start)/1000)+' 秒')
  message()
  const timer=setInterval(message,1000)
  let msg='',done=false
  try{
    const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(project),signal:request.signal})
    if(response.status===401){
      authorized=false;show('#auth')
      $('#auth .alert').textContent='授权已过期或密钥不正确，请重新输入。'
      $('#auth .alert').hidden=false
      return
    }
    if(!response.ok||!response.headers.get('content-type')?.includes('video/mp4')){
      const json=await response.json().catch(()=>({}))
      throw Error(json.error||'云端导出失败，请重试或缩短时长。')
    }
    const fileBlob=await response.blob()
    if(!fileBlob.size||fileBlob.size!==Number(response.headers.get('x-video-bytes')))throw Error('下载不完整，请重试。')
    authorized=true
    download(fileBlob,file,true)
    msg='视频已生成 · '+(fileBlob.size/1e6).toFixed(1)+' MB'
    done=true
  }catch(error){
    msg=request.signal.aborted?'已取消下载':error.message
  }finally{
    clearInterval(timer);request=null
    $('#export span').textContent='云端生成 MP4'
    $('#export').disabled=!project
    status(msg,done)
  }
}
$('#export').onclick=()=>authorized?encode():show('#auth')
$('#auth form').onsubmit=e=>{
  e.preventDefault()
  const key=$('#key').value.trim()
  $('#key').value='';$('#auth').close()
  if(key)encode(key)
}
$('#auth').onclose=()=>{$('#key').value=''}
const demo=new URLSearchParams(location.search).get('demo')
const initial=samples.find(s=>s.demo===demo)||samples.find(s=>s.demo==='sector-swarm')
const startPrint=new URLSearchParams(location.search).get('print')
let printStudio
async function switchMode(print){
  stop()
  if(print&&!printStudio){
    try{
      $('#still').disabled=true
      const {createStudio}=await import('./prints/studio.mjs')
      printStudio=createStudio(download,(t,rows,copy,sampleData)=>{
        const film=filmProject(t,rows,copy)
        const example=sampleData?examples.find(e=>e.demo===film.templateId):null
        analyze(rows,example,{},film)
        switchMode(false)
        if(!example)sampleSelect.options[0].textContent='来自图表库的数据'
        $('#stage').scrollIntoView({block:'center'})
      })
    }catch(e){status('出图工具加载失败，请刷新重试。');return}
    finally{$('#still').disabled=false}
  }
  $('#motionStudio').hidden=print
  $('#prints').hidden=!print
  $('#export').hidden=$('#help').hidden=print
  $('#svgSave').hidden=$('#pngSave').hidden=!print
  $('#still').textContent=print?'动态图表':'图表库'
  $('nav h1').textContent=print?'一键出图':'动态图表工作室'
  document.title=$('nav h1').textContent+' · Eco GEO'
  if(print)printStudio(startPrint,table&&!sample?table:null)
  else{
    const address=new URL(location.href)
    address.searchParams.delete('print')
    if(sample)address.searchParams.set('demo',sample.demo)
    history.replaceState(null,'',address)
    if(!table)analyze(initial.rows,initial)
    else paint()
  }
}
$('#still').onclick=()=>switchMode($('#prints').hidden)
$('#browseFilms').onclick=async()=>{
  await switchMode(true)
  if(!$('#prints').hidden)$('#printLibrary').scrollIntoView()
}
if(startPrint!==null)switchMode(true)
else analyze(initial.rows,initial)
fetch(url,{cache:'no-store'}).then(r=>r.json()).then(s=>{authorized=s.authorized===true}).catch(()=>{})
