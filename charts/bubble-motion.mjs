import {timeline,bubbleClock} from './events.mjs'

// Shape-preserving Hermite tangents on the display axis. Monotone stretches
// stay monotone. A reversal reaches the observed extremum with no overshoot.
export function shape(a,b,c,d,h0,h,h1,t){
  const delta=(c-b)/h
  if(!delta||t===0)return b
  if(t===1)return c
  const slope=(left,right,x,y)=>left*right>0?
    3*(x+y)/((x+2*y)/left+(2*x+y)/right):0
  const m=a==null?delta:slope((b-a)/h0,delta,h0,h)
  const n=d==null?delta:slope(delta,(d-c)/h1,h,h1)
  return b+t*(h*m+t*(3*(c-b)-h*(2*m+n)+t*(h*(m+n)-2*(c-b))))
}

export function trajectories(project){
  const {data,options:o={}}=project
  const {rows,times}=timeline(data),clock=bubbleClock(times)
  const {knots}=clock
  const log=o.xScale==='log'
  const sized=data.every(d=>d.size!=null)&&data.some(d=>d.size>0)
  const peak=sized?Math.max(...data.map(d=>d.size)):1
  const frames=rows.map(batch=>new Map(batch.map(d=>[d.entity,{
    name:d.entity,group:d.group,x:log?Math.log(d.x):d.x,y:d.y,w:sized?d.size/peak:1
  }])))
  const extrema=new Map()
  for(const frame of frames)for(const [name,d] of frame)
    if(!extrema.has(name)||extrema.get(name).w<d.w)extrema.set(name,d)
  // Constant z-order even when two series pass one another in size.
  const order=[...extrema.values()].sort((a,b)=>b.w-a.w)
  const ids=new Map(order.map((d,i)=>[d.name,i]))
  const panels=frames.map((frame,i)=>{
    const next=frames[i+1]||frame
    const names=[...new Set([...frame.keys(),...next.keys()])].sort((a,b)=>ids.get(a)-ids.get(b))
    const h=knots[i+1]-knots[i]||1,h0=knots[i]-knots[i-1]||h,h1=knots[i+2]-knots[i+1]||h
    return names.map(name=>{
      const a=frames[i-1]?.get(name),b=frame.get(name),c=next.get(name),d=frames[i+2]?.get(name)
      if(!b||!c)return t=>({...b||c,alpha:b?1-t:t})
      const interpolate=(key,t)=>shape(a?.[key],b[key],c[key],d?.[key],h0,h,h1,t)
      return t=>({name,group:b.group,x:interpolate('x',t),y:interpolate('y',t),
        w:Math.max(0,interpolate('w',t)),alpha:1})
    })
  })
  return {clock,frames,order,peak,sized,log,at(p){
    const view=clock.at(p)
    return {...view,marks:panels[view.i].map(f=>f(view.t)).filter(d=>d.alpha>0&&d.w>0)}
  }}
}
