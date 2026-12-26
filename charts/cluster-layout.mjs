import {timeline,bubbleClock} from './events.mjs'
import {shape} from './bubble-motion.mjs'

const blend=(a,b,t)=>a+(b-a)*t
const smooth=t=>t*t*(3-2*t)
const bound=(x,a,b)=>Math.min(b,Math.max(a,x))

// Split the actual drawing surface in proportion to peak group mass.
// Split positions stay fixed when two groups trade places in the ranking.
function partition(groups,x,y,w,h){
  if(groups.length===1){
    const g=groups[0]
    g.w=w;g.h=h;g.x=x+w/2;g.y=y
    return
  }
  const along=w>h*.93
  const sum=groups.reduce((n,d)=>n+d.weight,0)
  let split=1,total=groups[0].weight
  while(split<groups.length-1&&Math.abs(total+groups[split].weight-sum/2)<Math.abs(total-sum/2))
    total+=groups[split++].weight
  const q=total/sum
  partition(groups.slice(0,split),x,y,along?w*q:w,along?h:h*q)
  partition(groups.slice(split),along?x+w*q:x,along?y:y+h*q,along?w*(1-q):w,along?h:h*(1-q))
}

// Place the two largest discs near the centre. Grow an irregular perimeter
// by trying tangent sites on existing discs. Keep the same neighbours even
// if the order by value changes. Work in normalized units, not pixels.
function pack(nodes,aspect){
  const placed=[]
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  function put(d,x,y){
    d.x=x;d.y=y
    left=Math.min(left,x-d.r);right=Math.max(right,x+d.r)
    top=Math.min(top,y-d.r);bottom=Math.max(bottom,y+d.r)
    placed.push(d)
  }
  const gap=nodes[0].r*.019
  for(const [i,d] of nodes.entries()){
    if(!i){put(d,0,0);continue}
    const a=nodes[0],b=nodes[1]
    const angle=aspect>1 ? -.21 : Math.PI*.41
    const s=(a.r+b.r+gap)
    const ax=Math.cos(angle)*s,ay=Math.sin(angle)*s
    if(i===1){put(d,ax,ay);continue}
    const cx=ax*b.r/(a.r+b.r),cy=ay*b.r/(a.r+b.r)
    let best=Infinity,px=right+gap+d.r,py=0
    for(const u of placed){
      for(let k=0;k<24;k++){
        const theta=k*Math.PI/12+i*2.39996
        const x=u.x+Math.cos(theta)*(u.r+d.r+gap)
        const y=u.y+Math.sin(theta)*(u.r+d.r+gap)
        const score=Math.hypot((x-cx)/aspect,y-cy)+.4*Math.max(
          (Math.max(right,x+d.r)-Math.min(left,x-d.r))/aspect,
          Math.max(bottom,y+d.r)-Math.min(top,y-d.r))
        if(score>=best)continue
        if(placed.some(v=>v!==u&&(v.x-x)**2+(v.y-y)**2<(v.r+d.r+gap)**2))continue
        px=x;py=y;best=score
      }
    }
    put(d,px,py)
  }
  for(const d of nodes){d.x-=(left+right)/2;d.y-=(top+bottom)/2}
}

// Large tables: keep contact queries local with an x-sorted sweep.
// Project small discs further than large ones when making room.
function relax(nodes,passes,space,ratio){
  if(nodes.length<=1)return
  const edge=d=>d.x-d.r
  for(let k=0;k<passes;k++){
    if(ratio&&k<Math.min(12,passes*.55)){
      for(const d of nodes){
        d.x*=1-.046/ratio
        d.y*=1-.046*ratio
      }
    }
    nodes.sort((a,b)=>edge(a)-edge(b))
    for(let i=0;i<nodes.length;i++){
      const a=nodes[i]
      for(let j=i+1;j<nodes.length;j++){
        const b=nodes[j]
        const dx=b.x-a.x,dy=b.y-a.y,min=a.r+b.r+space
        if(dx>min)break
        if(Math.abs(dy)>=min)continue
        const r=Math.sqrt(dx*dx+dy*dy)
        if(r>=min)continue
        const f=(min-r)/(r||1)
        const q=b.r*b.r/(a.r*a.r+b.r*b.r||1)
        const x=r?dx*f:min,y=dy*f
        a.x-=q*x;a.y-=q*y;b.x+=(1-q)*x;b.y+=(1-q)*y
      }
    }
  }
}

function center(nodes){
  if(!nodes.length)return {width:0,height:0}
  const left=Math.min(...nodes.map(d=>d.x-d.r)),right=Math.max(...nodes.map(d=>d.x+d.r))
  const top=Math.min(...nodes.map(d=>d.y-d.r)),bottom=Math.max(...nodes.map(d=>d.y+d.r))
  for(const d of nodes){d.x-=(left+right)/2;d.y-=(top+bottom)/2}
  return {width:right-left,height:bottom-top}
}

function arrange(group,frames,area,ratio){
  const seed=[...group.members.values()].sort((a,b)=>b.r-a.r||a.id-b.id)
  if(!seed.length)return Infinity
  const base=seed[0].r
  if(seed.length<=86)pack(seed,ratio)
  else {
    // Golden angle initialisation for high-cardinality imports.
    let mass=0
    seed.forEach((d,i)=>{
      const radius=Math.sqrt(mass*1.45)
      d.x=Math.cos(2.39996*i)*radius*Math.sqrt(ratio)
      d.y=Math.sin(2.39996*i)*radius/Math.sqrt(ratio)
      mass+=d.r*d.r
    })
    relax(seed,34,base*.009,ratio)
    center(seed)
  }
  const peak=seed.reduce((n,d)=>n+d.r*d.r,0)
  let fit=Infinity
  for(const f of frames){
    const list=f.buckets[group.id]
    if(!list.length)continue
    const k=Math.sqrt(f.sums[group.id]/area/peak)
    for(const d of list){
      const anchor=group.members.get(d.name)
      d.x=anchor.x*k;d.y=anchor.y*k
    }
    // Use each period's actual radii, including simultaneous entrants.
    relax(list,list.length>500?35:64,Math.min(.028,base*.035)*Math.sqrt(k),ratio)
    const {width,height}=center(list)
    fit=Math.min(fit,group.innerW/width,group.innerH/height)
  }
  return fit
}

export function clusterLayout(project,width,height){
  const {times,rows}=timeline(project.data),clock=bubbleClock(times)
  // Give recent decades more screen time on long historical panels. Warp
  // the camera clock, never the data or the spacing of interpolation knots.
  const century=clock.years&&Number(times.at(-1))-Number(times[0])>=120
  function camera(p){
    if(!century)return p
    const t=bound((p-.02)/.92,0,1)
    return .02+.92*t*(1.84-.84*t)
  }
  function progress(i){
    if(!century)return clock.progress(i)
    return .02+.92*2*clock.knots[i]/(1.84+Math.sqrt(1.84**2-3.36*clock.knots[i]))
  }
  const area=Math.max(...project.data.map(d=>d.value))||1
  const names=new Map(),index=new Map()
  for(const d of project.data){
    if(!names.has(d.entity))names.set(d.entity,names.size)
    if(!index.has(d.group))index.set(d.group,index.size)
  }
  const groups=[...index].map(([name,id])=>({name,id,members:new Map(),peak:0}))
  const frames=rows.map(batch=>{
    const points=new Map(),sums=groups.map(()=>0),counts=groups.map(()=>0)
    const buckets=groups.map(()=>[])
    for(const d of batch){
      const g=index.get(d.group),group=groups[g],id=names.get(d.entity)
      const r=Math.sqrt(d.value/area),name=d.entity
      sums[g]+=d.value;counts[g]++
      if(r>0&&(!group.members.has(name)||group.members.get(name).r<r))
        group.members.set(name,{id,name,r})
      const point={g,name,id,r,value:d.value,x:0,y:0}
      if(r>0)buckets[g].push(point)
      points.set(name,point)
    }
    for(const g of groups)g.peak=Math.max(g.peak,sums[g.id])
    return {points,sums,counts,buckets}
  })
  const mean=groups.reduce((sum,g)=>sum+g.peak,0)/groups.length||1
  for(const g of groups)g.weight=.42+.58*Math.sqrt(g.peak/mean)
  const sorted=[...groups].sort((a,b)=>b.weight-a.weight)
  partition(sorted,0,0,width,height)
  // Reserve each header as a no-fly zone. Choose the least obstructed arc
  // once for each transfer, so a mid-transition seek follows the same route.
  function arc(a,b){
    const dx=b.x-a.x,dy=b.y-a.y
    let best=Infinity,route=.14
    for(const bend of [.14,-.14,.26,-.26,.38,-.38,0]){
      let score=0
      for(let i=1;i<15;i++){
        const t=i/15,c=Math.sin(Math.PI*t)*bend
        const x=a.x+t*dx-dy*c,y=a.y+t*dy+dx*c
        const r=Math.sqrt(blend(a.r*a.r,b.r*b.r,t))
        score+=Math.max(0,r-x,x+r-width,r-y,y+r-height)
        for(const g of groups){
          const gapX=Math.max(0,Math.abs(x-g.x)-g.titleWidth/2)
          const gapY=Math.max(0,Math.abs(y-g.titleY)-g.head*.32)
          score+=Math.max(0,r+8-Math.hypot(gapX,gapY))
        }
      }
      if(score<best){best=score;route=bend}
      if(!best)break
    }
    return route
  }
  let scale=Infinity
  for(const g of groups){
    g.head=bound(g.h*.19,Math.min(43,g.h*.30),66)
    g.titleWidth=Math.min(g.w*.91,(4.8+[...g.name].length)*g.head*.51)
    g.titleY=g.y+g.head*.39
    g.innerW=g.w*.95
    g.innerH=(g.h-g.head)*.944
    g.cy=g.y+g.head+g.innerH/2
    scale=Math.min(scale,arrange(g,frames,area,bound(g.innerW/g.innerH,.65,1.6)))
  }
  if(!Number.isFinite(scale))scale=1
  for(const f of frames)for(const d of f.points.values()){
    const cell=groups[d.g]
    d.x=cell.x+d.x*scale;d.y=cell.cy+d.y*scale;d.r*=scale
  }
  const panels=frames.map(({points},i)=>{
    const next=frames[i+1]?.points||points
    return [...new Set([...points.keys(),...next.keys()])].map(name=>{
      const a=points.get(name),b=next.get(name),u=a?.r?a:b||a,v=b?.r?b:a||b
      const target=b||a,start=a||b
      const before=frames[i-1]?.points.get(name),after=frames[i+2]?.points.get(name)
      const {knots}=clock
      const h=knots[i+1]-knots[i]||1
      const from=before?.g===start.g&&before.r?before:null,to=after?.g===target.g&&after.r?after:null
      const h0=knots[i]-knots[i-1]||h,h1=knots[i+2]-knots[i+1]||h
      const move=start.g!==target.g
      const curve=move?arc(u,v):0
      return t=>{
        const f=move?smooth(t):t
        const value=move||!a||!b?blend(a?.value||0,b?.value||0,f):
          shape(from?.value,a.value,b.value,to?.value,h0,h,h1,t)
        const r=scale*Math.sqrt(Math.max(0,value)/area)
        const g=f<.5?start.g:target.g
        const pos=key=>move||!a?.r||!b?.r?blend(u[key],v[key],f):
          shape(from?.[key],u[key],v[key],to?.[key],h0,h,h1,f)
        const dx=v.x-u.x,dy=v.y-u.y
        const bend=move?Math.sin(Math.PI*f)*curve:0
        return {g,name,r,value,id:u.id,x:pos('x')-dy*bend,y:pos('y')+dx*bend,
          mix:move?f:0,from:start.g,to:target.g}
      }
    })
  })
  return {groups,scale,area,clock:{...clock,progress,at:p=>clock.at(camera(p))},at(p){
    const {time,i,t}=clock.at(camera(p))
    const nodes=panels[i].map(fn=>fn(t)).filter(d=>d.r>0)
    const sums=groups.map(()=>0),counts=frames[i].counts
    for(const d of nodes){
      sums[d.from]+=d.value*(1-d.mix);sums[d.to]+=d.value*d.mix
    }
    // Seekable: resolve contacts from the interpolated pose, not the last
    // rendered frame. This also works for dropped frames and reverse seeks.
    const moving=nodes.some(d=>d.mix>0&&d.mix<1)
    relax(nodes,nodes.length>600?3:moving?20:10,.85,0)
    for(const d of nodes){
      const g=groups[d.g]
      const travelling=d.mix>0&&d.mix<1
      d.x=bound(d.x,d.r,width-d.r)
      d.y=bound(d.y,travelling?d.r:g.y+g.head+d.r,travelling?height-d.r:g.y+g.h-d.r)
    }
    nodes.sort((a,b)=>a.id-b.id)
    return {time,nodes,sums,counts}
  }}
}
