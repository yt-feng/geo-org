import {validate as validateProject} from './project.mjs'
import {parseText,readFile} from './import.mjs'
import {recommend} from './recommend.mjs'
import {createRenderer} from './draw.mjs'
import {samples} from './samples.mjs'

const $ = query => document.querySelector(query)
const all = query => [...document.querySelectorAll(query)]
const node = (tag,value='') => {
  const el=document.createElement(tag)
  el.textContent=value
  return el
}
const paths={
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
  path.setAttribute('d',paths[name]||paths.save)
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
const roleNames={time:'时间',entity:'对象',value:'指标',x:'横轴',y:'纵轴',size:'气泡大小',group:'分组',source:'来源',target:'去向'}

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
}
function play(){
  if(!project)return
  stop()
  if(progress>=1)progress=0
  playing=true;icon($('#play i'),'pause');$('#play').ariaLabel='暂停'
  const start=performance.now()-progress*project.duration*1000
  let prev=-100
  function frame(now){
    if(now-prev>=48){
      progress=Math.max(0,Math.min(1,(now-start)/1000/project.duration))
      paint();prev=now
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

function refresh(){
  const disabled=!project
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
  paint()
}
all('[data-theme]').forEach(btn=>btn.onclick=()=>{theme=btn.dataset.theme;refresh()})
$('#aspect').onchange=refresh
$('#duration').onchange=()=>{stop();refresh()}

function choose(index){
  stop()
  const choice=report.choices[index]
  project=choice?{...choice.project}:null
  if(racing(project))project.options={...project.options,...raceOptions}
  all('.choice').forEach((btn,k)=>btn.setAttribute('aria-pressed',k===index))
  refresh()
}
function analyze(rows,example,changes={},restore=null){
  const result=recommend(rows,changes)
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
    if(k===0)heading.append(node('em',restore?'已保存':'首选'))
    body.append(heading,node('small',reason))
    btn.append(icon(node('i'),id),body)
    btn.onclick=()=>{
      choose(k)
      if(matchMedia('(max-width:820px)').matches)$('#stage').scrollIntoView()
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){progress=0;play()}
    }
    $('#choices').append(btn)
  })
  if(!report.choices.length)$('#choices').append(node('p','请点「字段」调整对应列后重试。'))
  $('#sample').value=String(samples.indexOf(example))
  custom={}
  raceOptions=racing(restore)?{marker:restore.options.marker||'none'}:{}
  if(racing(restore)&&restore.options.focusEntity)raceOptions.focusEntity=restore.options.focusEntity
  const copy=restore||(!Object.keys(changes).length&&example)
  if(copy)for(const key of fields)if(typeof copy[key]==='string')custom[key]=copy[key]
  if(restore){
    if(['midnight','paper','forest'].includes(restore.theme))theme=restore.theme
    if(['16:9','9:16','1:1'].includes(restore.aspect))$('#aspect').value=restore.aspect
  }
  $('#duration').value=restore?.duration||report.choices[0]?.project.duration||8
  const steps=report.summary.timeCount-1
  progress=steps>0 ? (racing(report.choices[0]?.project) ? .06+.84*Math.round(.8*steps)/steps :
    .035+.895*Math.round(.7*steps)/steps) : .70
  choose(0)
  if(!request)status('')
}
const sampleSelect=$('#sample')
sampleSelect.add(new Option('我的数据','-1'));sampleSelect.options[0].disabled=true
samples.forEach((example,k)=>sampleSelect.add(new Option('示例 · '+example.name,String(k))))
sampleSelect.onchange=()=>{const s=samples[+sampleSelect.value];analyze(s.rows,s)}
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
  $('#race-settings').hidden=!racing(project)
  if(racing(project)){
    const focus=$('#focus')
    focus.replaceChildren(new Option('自动跟踪最后一期的第一名',''))
    for(const name of new Set(project.data.map(d=>d.entity)))focus.add(new Option(name,name))
    focus.value=project.options.focusEntity||''
    $('#marker').value=project.options.marker||'none'
  }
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
    $('#export span').textContent='导出 MP4'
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
analyze(samples[0].rows,samples[0])
fetch(url,{cache:'no-store'}).then(r=>r.json()).then(s=>{authorized=s.authorized===true}).catch(()=>{})
