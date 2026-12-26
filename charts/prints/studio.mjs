import {readFile,parseText} from '../import.mjs'
import {render,palettes,limits,matrix} from './ink.mjs'
import {catalog,recommendPrint} from './catalog.mjs'

const $=id=>document.getElementById(id)
const blob=svg=>new Blob([svg],{type:'image/svg+xml;charset=utf-8'})
function button(label,fn){
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=fn
  return b
}
function activate(id,key){
  for(const b of $(id).children)b.setAttribute('aria-pressed',String(b.value===key))
}
function tsv(data){
  return data.map(r=>r.map(v=>{
    const s=String(v??'')
    return /["\t\n\r,;，；]|^[\[{]/.test(s)?'"'+s.replaceAll('"','""')+'"':s
  }).join('\t')).join('\n')
}
export function createStudio(download,toFilm){
  let current,theme='paper',sample=true,filter='全部',url='',fileRequest=0
  let choices=[],pending,svgFile,backup
  const input=$('printInput'),title=$('printTitle'),source=$('printSource')
  const preview=$('printPreview'),error=$('printError'),png=$('pngSave'),svg=$('svgSave')
  function clear(msg=''){
    if(url)URL.revokeObjectURL(url)
    url=''
    preview.removeAttribute('src')
    preview.hidden=true
    error.textContent=msg
    error.hidden=!msg
    $('filmPreview').disabled=png.disabled=svg.disabled=true
  }
  function draw(){
    clearTimeout(pending)
    clear()
    try{
      const data=matrix(parseText(input.value))
      svgFile=blob(render(current,data,{title:title.value,source:source.value,theme}))
      url=URL.createObjectURL(svgFile)
      preview.alt=title.value||current.name
      preview.src=url
      preview.hidden=false
      $('filmPreview').disabled=svg.disabled=false
    }catch(e){clear(e.message)}
  }
  preview.onload=()=>{if(url&&preview.naturalWidth)png.disabled=false}
  preview.onerror=()=>{if(url)clear('此图无法显示，请检查输入内容。')}
  function name(){return title.value.trim().replace(/[\\/:*?"<>|]/g,'-').slice(0,65)||current.name}
  svg.onclick=()=>download(svgFile,name()+'.svg')
  $('filmPreview').onclick=()=>{
    try{
      const data=matrix(parseText(input.value))
      toFilm(current,data,{title:title.value||current.name,source:source.value,
        theme:theme==='night'?'midnight':theme==='paper'?'paper':'midnight'},sample)
    }catch(e){clear(e.message)}
  }
  png.onclick=()=>{
    const canvas=document.createElement('canvas'),file=name()+'.png'
    canvas.width=2400
    canvas.height=1440
    try{
      canvas.getContext('2d').drawImage(preview,0,0,2400,1440)
      canvas.toBlob(b=>b?download(b,file):clear('未能导出 PNG，请重试。'),'image/png')
    }catch{clear('当前浏览器未能生成 PNG，请重试。')}
  }
  function showChoices(){
    $('printChoices').replaceChildren(...choices.filter(t=>t!==current).slice(0,3).map(t=>button(t.name,()=>select(t))))
  }
  function select(t){
    current=t
    const {lo,hi}=limits(t)
    $('printName').textContent=t.name
    $('printHint').textContent=t.hint+' '+(lo===hi?lo:lo+'–'+hi)+' 行。'
    if(sample){
      input.value=tsv(t.rows)
      title.value=t.title
      source.value='示例数据'
    }
    $('printState').textContent=sample?'示例数据 · 可粘贴替换':'我的数据'
    $('loadExample').textContent=sample&&backup?'恢复我的数据':'载入示例'
    const address=new URL(location.href)
    address.searchParams.set('print',t.id)
    address.searchParams.delete('demo')
    history.replaceState(null,'',address)
    activate('printList',t.id)
    showChoices()
    draw()
  }
  function replaceExample(){
    if(sample){
      title.value=source.value=''
      sample=false
    }
    $('printState').textContent='我的数据'
    $('loadExample').textContent='载入示例'
  }
  function analyze(choose,preferred){
    try{
      const data=matrix(parseText(input.value))
      choices=recommendPrint(data,preferred)
      if(!title.value.trim())title.value=data[0].slice(1,4).join('、').slice(0,60)
      select(choose&&choices.length?choices[0]:current)
    }catch(e){choices=[];showChoices();clear(e.message)}
  }
  function imported(rows){
    fileRequest++
    clearTimeout(pending)
    replaceExample()
    title.value=source.value=''
    input.value=tsv(matrix(rows))
    analyze(true)
  }
  $('autoPrint').onclick=()=>{
    if(sample)replaceExample()
    analyze(true)
  }
  $('loadExample').onclick=()=>{
    fileRequest++
    if(sample&&backup){
      const b=backup
      backup=null
      sample=false
      input.value=b.input
      title.value=b.title
      source.value=b.source
      current=b.chart
      analyze(false)
    }else{
      if(!sample)backup={input:input.value,title:title.value,source:source.value,chart:current}
      sample=true
      choices=[]
      select(current)
    }
  }
  input.oninput=e=>{
    fileRequest++
    clearTimeout(pending)
    clear()
    replaceExample()
    const pasted=e.inputType==='insertFromPaste'
    if(pasted)title.value=source.value=''
    choices=[]
    showChoices()
    pending=setTimeout(()=>analyze(pasted,current.id),130)
  }
  title.oninput=source.oninput=draw
  const drop=$('printDrop'),file=$('printFile')
  async function open(f){
    if(!f)return
    clearTimeout(pending)
    const request=++fileRequest
    clear('正在读取表格…')
    try{
      const rows=await readFile(f)
      if(request===fileRequest)imported(rows)
    }catch(e){if(request===fileRequest)clear(e.message+' 编辑区保留了上一次的数据。')}
  }
  drop.onclick=()=>file.click()
  file.onchange=()=>{open(file.files[0]);file.value=''}
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
  drop.ondragleave=()=>drop.classList.remove('over')
  drop.ondrop=e=>{e.preventDefault();drop.ondragleave();open(e.dataTransfer.files[0])}
  for(const [id,p] of Object.entries(palettes)){
    const b=button(p.name,()=>{theme=id;activate('printThemes',theme);draw()})
    b.value=id
    const dot=document.createElement('i')
    dot.style.background=p.c[0]
    b.prepend(dot)
    $('printThemes').append(b)
  }
  activate('printThemes',theme)
  const cards=new Map()
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(isIntersecting){
      observer.unobserve(target)
      const t=catalog.find(t=>t.id===target.value)
      const chart=render(t).replace('0 0 1200 720','0 118 1200 530')
      target.firstChild.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(chart)
    }
  })
  for(const t of catalog){
    const b=button(t.name,()=>{
      select(t)
      $('printCanvas').scrollIntoView({block:'center'})
    }),img=document.createElement('img')
    b.value=t.id
    img.alt=''
    b.prepend(img)
    b.title=t.hint
    cards.set(t,b)
    observer.observe(b)
  }
  function library(){
    const q=$('printFind').value.trim().toLowerCase()
    const found=catalog.filter(t=>(filter==='全部'||filter===t.group)&&
      (t.name+' '+t.id+' '+t.hint).toLowerCase().includes(q))
    $('printCount').textContent=found.length
    $('printList').replaceChildren(...found.map(t=>cards.get(t)))
    if(!found.length)$('printList').textContent='此分类下没有匹配的图型。'
    activate('printGroups',filter)
    activate('printList',current?.id)
  }
  $('printFind').oninput=library
  for(const group of new Set(['全部',...catalog.map(t=>t.group)])){
    const b=button(group,()=>{filter=group;library()})
    b.value=group
    $('printGroups').append(b)
  }
  library()
  return (id,table)=>{
    $('motionData').hidden=!table
    $('motionData').onclick=()=>imported(table)
    if(!current&&table){
      current=catalog[0]
      imported(table)
    }else if(!current)select(catalog.find(t=>t.id===(id||'waterfall'))||catalog[0])
    else{
      const address=new URL(location.href)
      address.searchParams.set('print',current.id)
      address.searchParams.delete('demo')
      history.replaceState(null,'',address)
    }
  }
}
