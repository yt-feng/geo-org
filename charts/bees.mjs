import {timeline, compact} from './events.mjs'

const lerp=(a,b,t)=>a+(b-a)*t
const clamp=x=>Math.max(0,Math.min(1,x))
const blend=t=>t*t*(3-2*t)

// Keep a fixed left/right order per company throughout the film, independent
// of input row order and of the frame from which playback was started.
const hash=s=>{
  let n=2166136261
  for(const ch of s)n=Math.imul(n^ch.codePointAt(0),16777619)
  return n>>>0
}

function scaleFor(values){
  const low=Math.min(0,...values), high=Math.max(0,...values)
  const target=(high-low||1)/5
  const m=10**Math.floor(Math.log10(target))
  const step=m*([1,2,2.5,4,5,10].find(x=>x>=target/m)||10)
  const start=Math.floor(low/step), stop=Math.ceil(high/step)||(!low?1:0)
  const ticks=Array.from({length:stop-start+1},(_,i)=>(start+i)*step)
  return {ticks,lo:start*step,hi:stop*step}
}

// Solve horizontal constraints at a small number of knots, never a force
// simulation during playback. A constraint covers the *whole* interval, not
// just its endpoints: two circles may exchange heights between two samples.
function contacts(segment, radius){
  const contacts=[]
  for(const rows of segment.groups){
    // The first baseline in a return series is often identical for all
    // stocks. Adjacent constraints alone imply every more distant one.
    if(rows.length>1&&
       (rows.every(d=>d.y0===rows[0].y0)||rows.every(d=>d.y1===rows[0].y1))){
      const ordered=rows.slice().sort((a,b)=>a.id-b.id)
      for(let j=1;j<ordered.length;j++){
        const a=ordered[j-1],b=ordered[j]
        contacts.push([a.id,b.id,(a.peak+b.peak)*radius])
      }
      continue
    }
    const sweep=rows.slice().sort((a,b)=>a.top-b.top)
    for(let i=0;i<sweep.length;i++){
      const a=sweep[i], ar=a.peak*radius
      for(let j=i+1;j<sweep.length;j++){
        const b=sweep[j]
        if(b.top>=a.bottom+ar+radius)break
        const d0=a.y0-b.y0,d1=a.y1-b.y1
        const dy=d0*d1<=0?0:Math.min(Math.abs(d0),Math.abs(d1))
        const span=ar+b.peak*radius
        if(dy>=span)continue
        const dx=Math.sqrt(span*span-dy*dy)
        contacts.push(a.id<b.id?[a.id,b.id,dx]:[b.id,a.id,dx])
      }
    }
  }
  return contacts
}

function place(segments,radius){
  let maxSpan=0, previous=[]
  for(let j=0;j<=segments.length;j++){
    const before=segments[j-1],after=segments[j]
    const next=after?contacts(after,radius):[]
    const nodes=new Map()
    for(const segment of [before,after]){
      if(segment)for(const d of segment.points)nodes.set(d.id,{id:d.id,left:0,right:0,links:[]})
    }
    const ordered=[...nodes.values()].sort((a,b)=>a.id-b.id)
    for(const edges of [previous,next]){
      for(const [a,b,dx] of edges)nodes.get(a).links.push([nodes.get(b),dx])
    }
    // Averaging the earliest and latest feasible solutions centers every
    // independent chain without shifting any company's vertical coordinate.
    for(const a of ordered)for(const [b,dx] of a.links)b.left=Math.max(b.left,a.left+dx)
    for(let i=ordered.length-1;i>=0;i--){
      const a=ordered[i]
      for(const [b,dx] of a.links)a.right=Math.max(a.right,b.right+dx)
      maxSpan=Math.max(maxSpan,a.right)
      a.x=(a.left-a.right)/2
    }
    if(before)for(const d of before.points)d.x1=nodes.get(d.id).x
    if(after)for(const d of after.points)d.x0=nodes.get(d.id).x
    previous=next
  }
  return maxSpan+2*radius
}

export function swarmLayout(project,box){
  const {data,templateId}=project
  const single=templateId==='single-swarm'
  const {rows:frames}=timeline(data)
  const sized=data.every(d=>Number.isFinite(d.size)&&d.size>=0)&&data.some(d=>d.size>0)
  const maxSize=sized?Math.max(...data.map(d=>d.size)):1
  const weight=d=>sized?d.size/maxSize:1
  const lane=d=>single?'':String(d.group??'')
  const groups=[...new Set(data.map(lane))]
  const band=(box.right-box.left)/groups.length
  const limit=Math.min(single?36:24,band*.34)
  const {ticks,lo,hi}=scaleFor(data.map(d=>d.value))
  const y=v=>lerp(box.bottom-limit-4,box.top+limit+4,(v-lo)/(hi-lo))
  const key=d=>JSON.stringify([lane(d),d.entity])
  const keys=[...new Set(data.map(key))].sort((a,b)=>hash(a)-hash(b)||(a<b?-1:1))
  const ids=new Map(keys.map((id,i)=>[id,i]))
  const maps=frames.map(rows=>new Map(rows.map(d=>[ids.get(key(d)),d])))
  const count=Math.max(1,maps.length-1)
  const steps=maps.length===1?1:Math.min(7,Math.ceil(96/count))
  const segments=[]
  for(let i=0;i<count;i++){
    const left=maps[i],right=maps[i+1]??left
    const batch=[]
    for(const id of new Set([...left.keys(),...right.keys()])){
      const a=left.get(id),b=right.get(id)
      const start=a??b,end=b??a
      batch.push({id,group:groups.indexOf(lane(start)),entity:start.entity,
        from:start.value,to:end.value,w0:weight(start),w1:weight(end),visible0:+!!a,visible1:+!!b})
    }
    for(let j=0;j<steps;j++){
      const p=j/steps,q=(j+1)/steps
      const bins=groups.map(()=>[])
      const points=batch.map(d=>{
        const y0=y(lerp(d.from,d.to,p)),y1=y(lerp(d.from,d.to,q))
        const peak=Math.sqrt(Math.max(lerp(d.w0,d.w1,p),lerp(d.w0,d.w1,q)))
        const item={...d,y0,y1,peak,top:Math.min(y0,y1),bottom:Math.max(y0,y1)}
        bins[d.group].push(item)
        return item
      })
      segments.push({groups:bins,points})
    }
  }
  // Use one area scale for every frame AND every sector. For a very dense
  // sample shrink all horizontal distances together with radius. Vertical
  // distances stay fixed, so this still satisfies every pairwise constraint.
  let radius=limit, shrink=1
  const width=band*.96
  for(let pass=0;pass<4;pass++){
    const span=place(segments,radius)
    shrink=Math.min(1,width/span)
    if(shrink>=.98||pass===3)break
    radius*=Math.sqrt(shrink)
  }
  radius*=shrink*.93
  const center=g=>box.left+band*(g+.5)
  function at(u){
    const cursor=clamp(u)*(maps.length-1)
    const i=Math.min(count-1,Math.floor(cursor))
    const t=cursor-i
    const j=Math.min(steps-1,Math.floor(t*steps))
    const local=t*steps-j
    const dots=[]
    for(const d of segments[i*steps+j].points){
      const opacity=lerp(d.visible0,d.visible1,blend(t))
      if(opacity<=0)continue
      const value=t===1?d.to:lerp(d.from,d.to,t)
      const x=center(d.group)+shrink*lerp(d.x0,d.x1,local)
      const r=radius*Math.sqrt(lerp(d.w0,d.w1,t))
      dots.push({entity:d.entity,group:d.group,x,y:y(value),value,r,opacity})
    }
    return dots
  }
  return {at,single,groups,band,center,y,ticks,lo,hi,sized,maxSize,radius}
}

function sampleRows(){
  const groups=['科技','工业','金融','医疗','消费','通信','能源']
  const dates=[2,3,4,5,6,9,10,11,12,13,16,17,18]
  const rows=[['日期','股票','行业','涨跌幅','市值（亿元）']]
  const targets=[12,4,-5,2,-6,7,-11]
  for(const [day,date] of dates.entries()){
    const p=day/12
    for(const [g,sector] of groups.entries()){
      for(let i=0;i<18;i++){
        const ticker='QKMFZVO'[g]+String.fromCharCode(65+(i*7+g)%26)+String.fromCharCode(65+(i*3+2*g)%26)
        const beta=targets[g]*p
        const noise=5.3*Math.cos(i*1.77+g*2+p*3)+3.2*Math.sin(i*3.13+g+p*4)
        const daily=2.3*Math.sin(g*1.1+p*10)-4.4*Math.sin(p*6)
        const value=+(beta+noise+daily).toFixed(2)
        const cap=Math.round((3800-270*g)*(1+.01*value)/(1+.28*i)**1.6)
        rows.push(['2025-06-'+String(date).padStart(2,'0'),ticker,sector,value,cap])
      }
    }
  }
  return rows
}
export const beeSample={
  name:'股票行业分布',title:'科技股领涨，哪些行业掉队？',
  subtitle:'七个行业的累计涨跌幅 · 每个圆代表一只股票',
  source:'模拟行情，证券代码均为虚构',rows:sampleRows()
}

// Keep the number of labels small. Prefer a representative from each
// sector, not the noisiest return. Never mask a neighboring point with text.
function tagLeaders(dots,stage,layout,box,focus,circle){
  const {R,text,line,ink,accent,bg}=stage
  const {left,top,bottom}=box
  const order=dots.filter(d=>d.opacity>.75&&d.r>0).sort((a,b)=>b.r-a.r)
  const focusDot=order.find(d=>d.entity===focus)
  const selected=new Set()
  const labels=[]
  for(const d of focusDot?[focusDot,...order]:order){
    const chosen=d===focusDot
    if(!chosen&&((focusDot&&d.entity===focus)||labels.length>=(layout.single?7:layout.groups.length)))continue
    if(!layout.single&&selected.has(d.group))continue
    const short=Array.from(d.entity).length<=6
    if(!chosen&&!short)continue
    const width=Math.max(30,Math.min(chosen?146:100,Array.from(d.entity).reduce((s,c)=>s+(/^[A-Za-z0-9]$/.test(c)?16:23),0)))
    const r=d.r
    if(chosen){
      circle(d.x,d.y,r+3,accent)
      circle(d.x,d.y,r,bg)
      circle(d.x,d.y,Math.max(.25,r-2),accent)
    }
    const places=[[0,-1],[0,1],[1,0],[-1,0]]
    let target
    for(const [dx,dy] of places){
      const x=d.x+dx*(r+width/2+7),y=d.y+dy*(r+19)
      const l=x-width/2-3,h=x+width/2+3,t=y-13,b=y+13
      if(t<top||b>bottom||l<left||h>R)continue
      if(labels.some(a=>a.l<h&&a.h>l&&a.t<b&&a.b>t))continue
      if(dots.some(a=>a!==d&&a.x+a.r>l&&a.x-a.r<h&&a.y+a.r>t&&a.y-a.r<b))continue
      target={x,y,l,h,t,b}
      break
    }
    if(!target&&chosen){
      const x=Math.min(R-width/2-3,Math.max(left+width/2+3,d.x))
      const y=d.y>(top+bottom)/2?bottom-14:top+14
      target={x,y,l:x-width/2-3,h:x+width/2+3,t:y-13,b:y+13}
      line(d.x,d.y,x,y,accent,1.6,[3,4])
    }
    if(!target)continue
    selected.add(d.group)
    labels.push(target)
    text(d.entity,target.x,target.y,chosen?24:21,chosen?accent:ink,'center',700,width)
  }
}

export function bees(project){
  const o=project.options??{}
  const {rows}=timeline(project.data)
  let layout,lastWidth,lastHeight
  const yFormat=v=>(o.valuePrefix||'')+compact(v)+(o.valueSuffix||'')
  return (ctx,p,stage)=>{
    const {L,T,R,B,W,H,wide,ink,soft,grid,accent,palette,text,line,u}=stage
    const top=T+84,left=L+(wide?122:94),bottom=B-55
    if(!layout||W!==lastWidth||H!==lastHeight){
      layout=swarmLayout(project,{left,top,right:R,bottom})
      lastWidth=W;lastHeight=H
    }
    const {single,groups,center,band,ticks,y,sized,radius,maxSize}=layout
    const dots=layout.at(u)
    const color=d=>single?(d.value<0?palette[1]:d.value>0?palette[0]:soft):palette[d.group]
    const circle=(x,y,r,fill)=>{
      ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()
    }
    const actual=rows[Math.floor(u*(rows.length-1)+1e-9)]
    const positive=actual.filter(d=>d.value>0).length
    const negative=actual.filter(d=>d.value<0).length
    const breadth=actual.length-positive-negative
    const step=Math.min(W*.133,181)
    for(const [k,label] of ['上涨 '+positive,'下跌 '+negative,'持平 '+breadth].entries()){
      text(label,L+k*step,T+32,wide?29:25,single?[palette[0],palette[1],soft][k]:ink,'left',700,step-8)
    }
    if(sized){
      const gap=Math.min(165,W*.145)
      const n=wide?3:2
      const x=R-n*gap
      text(o.sizeLabel||'规模',x-13,T+32,24,soft,'right',400,x-13-L-3*step)
      for(let j=0;j<n;j++){
        const ratio=4**(1+j-n),r=radius*Math.sqrt(ratio)
        circle(x+j*gap+r,T+32,r,soft)
        text(compact(maxSize*ratio),x+j*gap+2*r+9,T+32,23,soft,'left',400,gap-2*r-12)
      }
    }else text('每个圆代表一个对象',R,T+32,24,soft,'right',400,W*.46)
    for(const v of ticks){
      line(left,y(v),R,y(v),v===0?soft:grid,v===0?2:1.2,v===0?[]:[3,6])
      text(yFormat(v),left-12,y(v),24,v===0?ink:soft,'right',v===0?700:400,left-14-L)
    }
    const threshold=o.threshold
    if(Number.isFinite(threshold)&&threshold!==0&&threshold>=layout.lo&&threshold<=layout.hi){
      line(left,y(threshold),R,y(threshold),accent,2,[9,6])
    }
    if(single){
      text('全部 '+actual.length+' 个对象',center(0),B-15,26,soft,'center',500)
    }else groups.forEach((group,i)=>{
      line(center(i)-band*.4,bottom+9,center(i)+band*.4,bottom+9,palette[i],3)
      text(group,center(i),B-15,wide?29:25,ink,'center',500,band*.95)
    })
    for(const d of dots){
      if(!d.r)continue
      ctx.globalAlpha=d.opacity*.91
      circle(d.x,d.y,d.r,color(d))
    }
    ctx.globalAlpha=1
    tagLeaders(dots,stage,layout,{top,left,bottom},o.focusEntity,circle)
    const focused=actual.find(d=>d.entity===o.focusEntity)
    return focused
      ?o.focusEntity+'  '+yFormat(focused.value)
      :'共 '+actual.length+' 个对象，'+positive+' 个高于零线，'+negative+' 个低于零线'
  }
}
