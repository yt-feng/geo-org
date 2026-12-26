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
export function events(project){
  const {data,templateId:id,options:o={}}=project
  if(o.narrate===false||['activity-swarm','population-pyramid','flow-network','force-clusters','rate-paths'].includes(id))return []
  const {rows,times}=timeline(data), result=[]
  if(times.length<2)return []
  const slope=id==='curve-trails'
  const val=d=>slope?d.y:id==='geo-bubbles'?d.size:d.y??d.value
  const key=d=>slope?d.x:d.entity
  const frames=rows.map(g=>new Map(g.map(d=>[key(d),val(d)])))
  const focus=o.focusEntity
  const threshold=o.threshold??(id==='spread-area'?0:undefined)
  const label=e=>slope?e+' 年期':String(e)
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
  const last=timeline(project.data).times.length-1
  const spacing=Math.max(1,Math.ceil(last*1.25/(project.duration*.84)))
  let next=1
  for(const event of list){
    if(event.index<next)continue
    captions.set(event.index,event.time+'   '+event.description)
    next=event.index+spacing
  }
  return {list,captions,at(index){
    if(!last)return ''
    const start=Math.max(1,index-Math.min(spacing,Math.ceil(last*2/project.duration))+1)
    for(let i=index;i>=start;i--)if(captions.has(i))return captions.get(i)
    return ''
  }}
}
