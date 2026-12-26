import {timeline,compact,fmt} from './events.mjs'
const span=(a,b,t)=>a+(b-a)*t
function nice(lo,hi){
  const step=(hi-lo||Math.abs(lo)||1)/5, power=10**Math.floor(Math.log10(step))
  const unit=([1,2,2.5,5,10].find(n=>n*power>=step)||10)*power
  const start=Math.floor(lo/unit),end=Math.max(start+1,Math.ceil(hi/unit))
  return Array.from({length:Math.min(10,end-start+1)},(_,i)=>(start+i)*unit)
}
export function observationsAt(data,time){
  const points=new Map()
  for(const d of data)if(d.actual!=null&&d.x<=Date.parse(time)&&Date.parse(d.time)<=Date.parse(time))points.set(d.x,d.actual)
  return [...points].sort((a,b)=>a[0]-b[0])
}
export function finance(project){
  const {data,templateId:id,options:o={}}=project
  const spread=id==='spread-area',future=id==='rate-paths'
  const {rows,times}=timeline(data)
  const frames=rows.map(r=>[...r].sort((a,b)=>a.x-b.x))
  const maps=frames.map(r=>new Map(r.map(d=>[d.x,d.y])))
  const actual=future?observationsAt(data,times.at(-1)):[]
  const xs=spread?times.map((_,i)=>i):data.map(d=>d.x)
  const yValues=spread?[0,...data.map(d=>d.value)]:[...data.map(d=>d.y),...actual.map(d=>d[1])]
  if(o.threshold!=null)yValues.push(o.threshold)
  const ticks=nice(Math.min(...yValues),Math.max(...yValues))
  const xMin=Math.min(...xs),xMax=Math.max(...xs)
  const last=times.length-1
  const terms=[...new Set(xs)].sort((a,b)=>a-b)
  const scaleLabels=terms.filter((_,i)=>i%Math.ceil(terms.length/6)===0)
  if(scaleLabels.at(-1)!==xMax)scaleLabels.push(xMax)
  return (ctx,p,s)=>{
    const {L,R,T,B,W,grid,soft,ink,accent,palette,text,line,u}=s
    const pos=u*last,i=Math.floor(pos+1e-9),j=Math.min(i+1,last),f=Math.max(0,pos-i)
    const left=L+96,right=R-42,top=T+74,base=B-68
    const X=x=>left+(x-xMin)/(xMax-xMin||1)*(right-left)
    const Y=y=>base-(y-ticks[0])/(ticks.at(-1)-ticks[0]||1)*(base-top)
    const axis=x=>spread?times[x]:future?new Date(x).toISOString().slice(0,7):x<1?compact(x*12)+'M':compact(x)+'Y'
    const title=spread?o.yLabel||'价差':future?'预期利率':o.yLabel||'收益率'
    text(title,L,T+16,25,soft,'left',500,W*.37)
    const key=(x,c,name,max)=>{line(x,T+15,x+34,T+15,c,5);text(name,x+46,T+15,24,ink,'left',500,max)}
    key(L+W*.41,spread?palette[0]:accent,spread?'正价差':future?'本期预期':'当期曲线',W*.21)
    key(L+W*.70,spread?palette[1]:future&&actual.length?ink:palette[0],spread?'负价差':future&&actual.length?'实际利率':'历史曲线',W*.24)
    for(const tick of ticks){
      line(left,Y(tick),right,Y(tick),tick===0?soft:grid,tick===0?2:1)
      text(compact(tick),left-14,Y(tick),22,soft,'right',400,86)
    }
    const step=future||spread?126:70
    let prev=-Infinity
    for(const x of scaleLabels){
      const px=X(x)
      if(x!==xMax&&(px-prev<step||right-px<step))continue
      prev=px
      text(axis(x),px,base+37,22,soft,'center',400,Math.min(128,step))
    }
    function path(points,c,width,alpha=1){
      if(!points.length)return
      ctx.globalAlpha=alpha
      ctx.beginPath()
      for(const [x,y] of points)ctx.lineTo(X(x),Y(y))
      ctx.strokeStyle=c;ctx.lineWidth=width;ctx.lineJoin='round';ctx.stroke()
      ctx.globalAlpha=1
    }
    function point(x,y,c,r=7){
      ctx.beginPath();ctx.arc(X(x),Y(y),r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()
    }
    if(o.threshold!=null&&o.threshold!==0){
      line(left,Y(o.threshold),right,Y(o.threshold),accent,2,[8,8])
      text('阈值 '+compact(o.threshold),right,Y(o.threshold)+(Y(o.threshold)<top+25?22:-22),22,accent,'right',700)
    }
    if(spread){
      const pts=data.slice(0,i+1).map((d,k)=>[k,d.value])
      if(j!==i&&f)pts.push([pos,span(data[i].value,data[j].value,f)])
      for(let k=1;k<pts.length;k++){
        const [a,b]=pts[k-1],[x,y]=pts[k]
        const segment=(sx,sy,ex,ey)=>{
          const color=sy+ey>=0?palette[0]:palette[1]
          ctx.beginPath();ctx.moveTo(X(sx),Y(0));ctx.lineTo(X(sx),Y(sy));ctx.lineTo(X(ex),Y(ey));ctx.lineTo(X(ex),Y(0))
          ctx.fillStyle=color;ctx.globalAlpha=.38;ctx.fill();ctx.globalAlpha=1
          line(X(sx),Y(sy),X(ex),Y(ey),color,4)
        }
        if(b*y<0){
          const cross=span(a,x,-b/(y-b))
          segment(a,b,cross,0);segment(cross,0,x,y)
        }else segment(a,b,x,y)
      }
      const [x,y]=pts.at(-1),rightSide=X(x)>right-100
      point(x,y,ink)
      text(fmt(y,o),X(x)+(rightSide?-14:14),Y(y)+(y<0?25:-25),27,ink,rightSide?'right':'left',700,158)
      return '当前价差   '+fmt(y,o)
    }
    const history=o.historyCount||7
    for(let n=Math.max(0,i-history);n<i;n++){
      path(frames[n].map(d=>[d.x,d.y]),palette[0],3,.1+.48*(1-(i-n-1)/history))
    }
    if(future){
      const observed=actual.filter(([x])=>x<=Date.parse(times[i]))
      path(observed,ink,5)
      for(const [x,y] of observed)point(x,y,ink,5)
      const now=X(Date.parse(times[i]))
      if(now>=left&&now<=right)line(now,top,now,base,soft,1.5,[6,6])
    }
    const active=frames[i].map(d=>[d.x,future?d.y:span(d.y,maps[j].get(d.x)??d.y,f)])
    if(future||!last){
      const clip=last&&i<last?Math.min(1,.25+f*2.2):last?1:Math.min(1,u*1.25)
      const start=X(active[0][0])
      ctx.save();ctx.beginPath();ctx.rect(start-10,top-15,20+clip*(X(active.at(-1)[0])-start),base-top+30);ctx.clip()
    }
    path(active,accent,5)
    for(const [x,y] of active)point(x,y,accent,6)
    if(future||!last)ctx.restore()
    const a=active[0],b=active.at(-1)
    if(!future){
      const d=b[1]-a[1]
      const unit=o.valueSuffix==='%'?' 个百分点':''
      return axis(b[0])+' − '+axis(a[0])+'   '+compact(d)+unit+(d<0?'   长端低于短端':'')
    }
    return '发布于 '+times[i]+'   ·   '+axis(b[0])+' 预期 '+fmt(b[1],o)
  }
}
