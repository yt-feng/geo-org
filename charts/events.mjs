import {editionStory} from './prints/story.mjs'

// Events are derived only from adjacent observations, never an interpolated frame.
export function timeline(data){
  const groups=new Map()
  for(const d of data){
    const stamp=String(d.time??'')
    if(!groups.has(stamp))groups.set(stamp,[])
    groups.get(stamp).push(d)
  }
  return {times:[...groups.keys()],rows:[...groups.values()]}
}
export const compact=n=>Number(n.toPrecision(4)).toLocaleString('en-US',{maximumSignificantDigits:4})
export const fmt=(n,o={})=>(o.valuePrefix||'')+compact(n)+(o.valueSuffix||'')
export const fraction=p=>Math.max(0,Math.min(1,(p-.06)/.84))

// Non-uniform year samples retain their calendar spacing, including the
// one-year observations around abrupt shocks. Seek and playback share an inverse.
export function bubbleClock(times){
  const last=times.length-1
  const dates=times.map(v=>/^\d{4}$/.test(v)?Number(v):NaN)
  const years=last>0&&dates.every((n,i)=>Number.isFinite(n)&&(!i||n>dates[i-1]))
  const axis=years?dates:times.map((_,i)=>i)
  const range=axis[last]-axis[0]||1
  const knots=axis.map(v=>(v-axis[0])/range)
  const progress=i=>.02+knots[i]*.92
  function at(p){
    const u=Math.max(0,Math.min(1,(p-.02)/.92))
    let a=0,b=last+1
    while(b-a>1){
      const mid=(a+b)>>1
      if(knots[mid]<=u+1e-10)a=mid
      else b=mid
    }
    const t=a===last?0:Math.max(0,(u-knots[a])/(knots[a+1]-knots[a]))
    const time=years?String(Math.floor(dates[0]+u*range+1e-8)):times[a]
    return {i:a,t,time}
  }
  return {knots,progress,at,years}
}

function populationMilestones(rows,times){
  // Describe the cross-section, never infer a cause or report an interpolated
  // value. A country median is not a population-weighted global average.
  const result=[],seen=new Set()
  const median=batch=>{
    const a=batch.map(d=>d.y).sort((x,y)=>x-y)
    const k=a.length>>1
    return a.length%2?a[k]:(a[k-1]+a[k])/2
  }
  let prior=median(rows[0])
  for(let i=1;i<rows.length;i++){
    const m=median(rows[i]),milestone=Math.floor(m/10)*10
    const add=(kind,description,score)=>result.push({index:i,time:times[i],kind,description,score})
    const prev=new Map(rows[i-1].map(d=>[d.entity,d.y]))
    const pairs=rows[i].filter(d=>prev.has(d.entity))
    const declined=pairs.filter(d=>d.y<prev.get(d.entity)).length
    if(i===rows.length-1)add('close','各地寿命中位数 '+compact(m)+' 岁',5)
    else if(pairs.length>10&&declined/pairs.length>.56&&m<prior)
      add('turn',declined+' / '+pairs.length+' 个经济体寿命下降',4+Math.min(.99,Math.abs(m-prior)/10))
    else if(milestone>prior&&!seen.has(milestone))
      add('threshold','寿命中位数达到 '+milestone+' 岁',3)
    else if(i%3===0)add('level','各地寿命中位数 '+compact(m)+' 岁',1)
    seen.add(milestone)
    prior=m
  }
  return result
}
export function events(project){
  const {data,templateId:id,options:o={}}=project
  if(id?.startsWith('film-'))return editionStory(project).list
  if(o.narrate===false||['activity-swarm','population-pyramid','flow-network','force-clusters','rate-paths'].includes(id))return []
  const {rows,times}=timeline(data), result=[]
  if(times.length<2)return []
  if(id==='scatter-trails'&&o.threshold==null&&!o.focusEntity&&/预期寿命/.test(o.yLabel)&&
    /人口/.test(o.sizeLabel)&&rows.every(r=>r.length>=40))return populationMilestones(rows,times)
  // In a sector film the subject is the sector, not a random ticker. Use
  // cross-sectional medians until a security or an individual limit is set.
  if(id==='sector-swarm'&&!o.focusEntity&&o.threshold==null){
    const medians=rows.flatMap((batch,i)=>{
      const bins=new Map()
      for(const {group,value} of batch){
        if(!bins.has(group))bins.set(group,[])
        bins.get(group).push(value)
      }
      return [...bins].map(([entity,values])=>{
        values.sort((a,b)=>a-b)
        const k=values.length>>1
        return {time:times[i],entity,value:values.length%2?values[k]:(values[k]+values[k-1])/2}
      })
    })
    const series=events({...project,templateId:'line-story',data:medians})
      .map(e=>({...e,description:'中位数 · '+e.description}))
    const end=medians.filter(d=>d.time===times.at(-1)).sort((a,b)=>b.value-a.value)
    if(end.length>1&&end[0].value>end.at(-1).value)series.push({index:times.length-1,time:times.at(-1),kind:'close',score:5,
      description:'中位数 · '+end[0].entity+' '+fmt(end[0].value,o)+'，'+end.at(-1).entity+' '+fmt(end.at(-1).value,o)})
    return series
  }
  if(id==='single-swarm'&&!o.focusEntity&&o.threshold==null){
    const breadth=rows.map((batch,i)=>({time:times[i],entity:'上涨占比',value:100*batch.filter(d=>d.value>0).length/batch.length}))
    return events({...project,templateId:'line-story',data:breadth,options:{threshold:50,valueSuffix:'%'}})
  }
  const slope=id==='curve-trails'
  const val=d=>slope?d.y:id==='geo-bubbles'?d.size:d.y??d.value
  const key=d=>slope?d.x:d.entity
  const frames=rows.map(g=>new Map(g.map(d=>[key(d),val(d)])))
  const focus=o.focusEntity
  const threshold=o.threshold??(id==='spread-area'?0:undefined)
  const label=e=>slope?(e<1?compact(e*12)+' 个月期':e+' 年期'):String(e)
  const num=n=>fmt(n,o)
  const metric=['scatter-trails','connected-scatter'].includes(id)?o.yLabel:id==='geo-bubbles'?o.sizeLabel:''
  for(let i=1;i<frames.length;i++){
    const curr=frames[i],prev=frames[i-1],past=frames[i-2]
    const keys=[...curr.keys()].filter(k=>prev.has(k)&&Number.isFinite(curr.get(k)))
    const selected=focus?keys.filter(k=>k===focus):keys
    const emit=(kind,description,score=0)=>result.push({index:i,time:times[i],kind,description:metric?metric+' · '+description:description,score})
    let crossing,spread,turn,breakout
    for(const a of selected){
      const x=curr.get(a),y=prev.get(a),z=past?.get(a)
      if(Number.isFinite(threshold)&&((x>threshold&&y<=threshold)||(x<threshold&&y>=threshold))){
        const delta=Math.abs(x-y)
        if(!breakout||delta>breakout.delta)breakout={delta,note:label(a)+(x>threshold?' 突破 ':' 跌破 ')+num(threshold)+'，报 '+num(x)}
      }
      if(Number.isFinite(z)&&(x-y)*(y-z)<0){
        const delta=Math.min(Math.abs(x-y),Math.abs(y-z))
        if(!turn||delta>turn.delta)turn={delta,note:label(a)+(x>y?' 由降转升':' 由升转降')+'   '+num(y)+' → '+num(x)}
      }
    }
    // Compare extremes in large panels; don't scan millions of uninteresting pairs.
    const order=keys.sort((a,b)=>curr.get(b)-curr.get(a))
    const candidates=order.length<=10?order:order.slice(0,2).concat(order.at(-1))
    for(const a of focus?selected:candidates){
      for(const b of candidates){
        if(a===b)continue
        const x=curr.get(a),y=curr.get(b),d=x-y,prior=prev.get(a)-prev.get(b)
        if(d>0&&prior<=0&&num(x)!==num(y)&&(!crossing||d>crossing.d))
          crossing={d,note:label(a)+' 超越 '+label(b)+'   '+num(x)+' / '+num(y)}
        if(d>Math.abs(prior)&&x>prev.get(a)&&y<prev.get(b)&&(!spread||d>spread.d)){
          const diff=o.valueSuffix==='%'?compact(d)+' 个百分点':num(d)
          spread={d,note:label(a)+' 与 '+label(b)+' 走势分化，差距扩大至 '+diff}
        }
      }
    }
    if(breakout)emit('threshold',breakout.note,4)
    if(crossing)emit('overtake',crossing.note,3)
    if(spread)emit('diverge',spread.note,2)
    if(turn)emit('turn',turn.note,1)
  }
  return result
}
export function narrator(project){
  const list=events(project), captions=new Map()
  const {times}=timeline(project.data),last=times.length-1
  if(project.templateId==='scatter-trails'){
    const clock=bubbleClock(times),chosen=[]
    for(const event of [...list].sort((a,b)=>b.score-a.score)){
      const p=clock.progress(event.index)
      if(chosen.some(other=>Math.abs(other.p-p)*project.duration<2.1))continue
      chosen.push({...event,p})
    }
    chosen.sort((a,b)=>a.p-b.p)
    for(const e of chosen)captions.set(e.index,e.time+'   '+e.description)
    return {list,captions,clock,at(index){return captions.get(index)||''},active(p){
      const e=chosen.findLast(d=>d.p<=p+1e-10)
      if(!e)return null
      const dt=(p-e.p)*project.duration
      if(dt>2&&e.index!==last)return null
      const alpha=e.index===last?1:Math.max(0,Math.min(1,(2-dt)/.32))
      return {...e,alpha}
    }}
  }
  const spacing=Math.max(1,Math.ceil(last*1.48/(project.duration*.84)))
  // Reserve space for boundary crossings before spending it on minor turns.
  const chosen=[],blocked=new Set()
  for(const event of [...list].sort((a,b)=>b.score-a.score)){
    if(blocked.has(event.index))continue
    chosen.push(event)
    for(let k=1-spacing;k<spacing;k++)blocked.add(event.index+k)
  }
  for(const event of chosen.sort((a,b)=>a.index-b.index))
    captions.set(event.index,event.time+'   '+event.description)
  return {list,captions,at(index){
    if(!last)return ''
    const start=Math.max(1,index-Math.min(spacing,Math.ceil(last*2/project.duration))+1)
    for(let i=index;i>=start;i--)if(captions.has(i))return captions.get(i)
    return ''
  }}
}
