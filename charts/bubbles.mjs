import {compact} from './events.mjs'
import {trajectories} from './bubble-motion.mjs'

// Circle colour distinguishes region; a fine, independent stroke keeps the
// smallest members visible through a crowd without inventing extra area.
const inks={
  midnight:['#ff516f','#06d4e5','#ffdc18','#8fe42c','#ae8bff','#ff8847','#63a6ff','#ed8cdc'],
  forest:['#ff926e','#5cf0e6','#ffe45e','#abf269','#b6acff','#f39ada','#70baff','#d9e7ce'],
  paper:['#ba1740','#007884','#b36600','#438319','#714dab','#ba4e17','#255aab','#ae3f87']
}
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const pretty=n=>{
  if(n===0)return '0'
  const abs=Math.abs(n)
  if(abs<.001||abs>=1e13)return n.toExponential(1)
  if(abs>=1e8)return compact(n/1e8)+'亿'
  if(abs>=1e6)return compact(n/1e4)+'万'
  return compact(n)
}

export function scale(values,log=false,life=false){
  let a=Math.min(...values),b=Math.max(...values)
  if(life&&a>=0&&b<=100&&a<50)return {a:0,b:100,ticks:[0,20,40,60,80,100]}
  if(log&&b/a>=10){
    // Geometric intervals: fourfold steps for two centuries of incomes.
    const base=[2,4,10,100].find(v=>v**6>=b/a)||10**Math.ceil(Math.log10(b/a)/6)
    const pivot=10**Math.ceil(Math.log10(a))
    const k=Math.floor(Math.log(a/pivot)/Math.log(base))
    const first=pivot*base**k
    const ticks=[]
    for(let v=first;v<=b*1.001&&ticks.length<9;v*=base)ticks.push(v)
    return {a:Math.log(first),b:Math.log(b)+Math.log(base)*.28,ticks}
  }
  if(log){a=Math.log(a);b=Math.log(b)}
  const span=b-a||Math.abs(a)*.1||1
  const unit=10**Math.floor(Math.log10(span/5))
  const step=([1,2,2.5,5,10].find(v=>v*unit>=span/5)||10)*unit
  const start=Math.floor(a/step),stop=Math.max(start+1,Math.ceil(b/step))
  const ticks=Array.from({length:Math.min(9,stop-start+1)},(_,i)=>(start+i)*step)
  return {a:start*step,b:stop*step,ticks:log?ticks.map(v=>Math.exp(v)):ticks}
}

function namesFor(model,focus,groups){
  const chosen=new Set(focus?[focus]:[])
  const {order}=model
  const top=group=>order.find(d=>d.group===group)
  for(const d of order.slice(0,2))chosen.add(d.name)
  if(groups.length<=5)for(const g of groups){
    const item=top(g)
    if(item)chosen.add(item.name)
  }
  for(const d of order)if(chosen.size<5)chosen.add(d.name)
  return [...chosen].slice(0,focus?6:5)
}

function labelPositions(marks,selected,left,right,top,bottom){
  const tags=[]
  for(const name of selected){
    const d=marks.find(v=>v.name===name)
    if(!d)continue
    const half=Math.min(60,[...name].reduce((s,c)=>s+(/[a-zA-Z0-9]/.test(c)?6.4:9.7),0)+4)
    const x=clamp(d.cx,left+half,right-half)
    tags.push({d,x,y:d.cy-d.r-18,half})
  }
  // Solve the same small deterministic system after a seek. Only labels
  // move; never alter the economic or demographic coordinates for packing.
  for(let pass=0;pass<12;pass++){
    for(let i=0;i<tags.length;i++){
      const a=tags[i]
      for(let j=0;j<i;j++){
        const b=tags[j],dx=a.x-b.x,dy=a.y-b.y
        const overlap=a.half+b.half+7-Math.abs(dx)
        if(overlap<=0||Math.abs(dy)>=24)continue
        const push=Math.min(overlap*.51,18)*(1-Math.max(0,Math.abs(dy)-18)/6)
        const side=dx>0?1:dx<0?-1:i%2?1:-1
        a.x+=side*push;b.x-=side*push
      }
      a.x=clamp(a.x,left+a.half,right-a.half)
      a.y=clamp(a.y,top+10,bottom-13)
    }
  }
  return tags
}

function legendSizes(peak){
  const magnitude=10**Math.floor(Math.log10(peak))
  const v=[5,2,1].find(n=>n*magnitude<=peak)*magnitude
  return [v/10,v/2,v]
}
export function bubbles(project){
  const {data,theme='midnight',options:o={}}=project
  const model=trajectories(project)
  const {peak,sized,log,order}=model
  const groups=[...new Set(data.map(d=>d.group).filter(Boolean))]
  const regional=groups.length>0&&groups.length<=8
  const focus=o.focusEntity
  const priority=namesFor(model,focus,groups)
  const colors=inks[theme]||inks.midnight
  const palette=new Map((regional?groups:order.map(d=>d.name)).map((v,i)=>[v,colors[i%colors.length]]))
  const life=/预期寿命|life expectancy/i.test(o.yLabel)
  const income=/人均收入|人均\s*GDP|GDP per capita/i.test(o.xLabel)
  const history=life&&income&&log&&sized&&model.clock.years&&order.length>80&&
    data.every(d=>d.y>=0&&d.y<=100&&!(d.x>12000&&d.y<37))
  const xa=scale(data.map(d=>d.x),log)
  const ya=scale(data.map(d=>d.y),false,life&&history)
  const refs=legendSizes(peak)
  return (ctx,p,s)=>{
    const {h,W,L,R,wide,tall,soft,ink,bg,accent,line,text,notes}=s
    const view=model.at(p),event=notes.active(p)
    const left=L+(wide?105:89),right=R-8,top=tall?381:262,bottom=h-(tall?336:sized&&!history?272:196)
    const size=history?76:sized?Math.min(53,380/Math.sqrt(order.length)):12
    const pad=history?0:size+4
    const X=x=>left+pad+(right-left-2*pad)*(x-xa.a)/(xa.b-xa.a)
    const Y=y=>bottom-pad-(bottom-top-2*pad)*(y-ya.a)/(ya.b-ya.a)
    const edge=theme==='paper'?'#13212a9f':'#f3fcffbd'
    const axis=theme==='paper'?'#435560':'#bbc2c5'
    const marks=view.marks.map(d=>({...d,cx:X(d.x),cy:Y(d.y),r:size*Math.sqrt(d.w),
      color:palette.get(regional?d.group:d.name)||colors[0]}))
    function dot(x,y,r,c,border,sw=1){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
      ctx.fillStyle=c;ctx.fill()
      if(border){ctx.strokeStyle=border;ctx.lineWidth=sw;ctx.stroke()}
    }
    const titleY=tall?106:67
    text(project.title,L,titleY,wide?66:55,ink,'left',700,W)
    const subY=tall?190:132
    text(project.subtitle,L,subY,wide?29:23,soft,'left',400,W)
    const band=tall?275:202
    if(regional){
      const step=Math.min(wide?178:140,W*.67/groups.length)
      groups.forEach((g,i)=>{
        dot(L+9+i*step,band,8.8,palette.get(g))
        text(g,L+30+i*step,band,24,ink,'left',500,step-35)
      })
    }else if(sized)text('面积 · '+(o.sizeLabel||'规模'),L,band,25,soft,'left',500,W*.6)
    else if(focus)text(focus,L,band,25,ink,'left',600,W*.6)
    text(view.time,R,band-1,view.time.length>6?44:61,ink,'right',700,W*.32)
    if(event){
      ctx.globalAlpha=event.alpha
      const stamp=event.time===view.time?'':event.time+' · '
      text(stamp+event.description,R,band+(tall?75:55),wide?27:22,soft,'right',500,W*.78)
      ctx.globalAlpha=1
    }

    line(left,top,left,bottom,axis,1.6)
    line(left,bottom,right,bottom,axis,1.6)
    for(const v of xa.ticks){
      const x=X(log?Math.log(v):v)
      line(x,bottom,x,bottom+8,axis,1.4)
      text(pretty(v),x,bottom+30,21,ink,'center',400,(right-left)/(xa.ticks.length+.5))
    }
    for(const v of ya.ticks){
      const y=Y(v)
      line(left-7,y,left,y,axis,1.5)
      text(pretty(v),left-14,y,21,ink,'right',400,60)
    }
    ctx.save()
    ctx.translate(L-4,(top+bottom)/2);ctx.rotate(-Math.PI/2)
    text(o.yLabel||'Y',0,0,24,ink,'center',500,bottom-top-8)
    ctx.restore()
    const xTitle=o.xLabel||'X'
    text(xTitle+(log?' · 对数轴':''),(left+right)/2,bottom+76,24,ink,'center',500,right-left)
    if(o.threshold!=null&&Y(o.threshold)>=top&&Y(o.threshold)<=bottom)
      line(left,Y(o.threshold),right,Y(o.threshold),accent,2,[8,8])

    for(const d of marks){
      ctx.globalAlpha=d.alpha*(focus&&focus!==d.name ? .42 : 1)
      const isFocus=d.name===focus
      dot(d.cx,d.cy,d.r,d.color+(sized?'91':'c7'),edge,Math.min(1.25,d.r*.58))
      if(isFocus)dot(d.cx,d.cy,d.r+4,'transparent',ink,2)
    }
    ctx.globalAlpha=1
    const tags=labelPositions(marks,priority,left+6,right,top+(event?30:0),bottom)
    for(const {d,x,y,half} of tags){
      const selected=d.name===focus
      ctx.globalAlpha=d.alpha*(focus&&!selected ? .62 : 1)
      if(Math.abs(x-d.cx)>half*.65||Math.abs(y-d.cy)>d.r+30)
        line(d.cx,d.cy-d.r,x,y+10,ink+'95',1.1)
      const font=selected?22:18
      // Use a narrow background-coloured keyline over dense translucent circles.
      ctx.font='500 '+font+'px "Noto Sans CJK SC","PingFang SC",sans-serif'
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
      ctx.strokeStyle=bg+'ca';ctx.lineWidth=3.6
      ctx.strokeText(d.name,x,y,half*2)
      text(d.name,x,y,font,ink,'center',500,half*2)
    }
    ctx.globalAlpha=1
    if(sized){
      // The population scale stays in a fixed unoccupied quadrant. Generic
      // user datasets get an external scale below the axis, never a moving key.
      if(history){
        const radii=refs.map(v=>size*Math.sqrt(v/peak))
        const spacing=31,total=radii.reduce((sum,r)=>sum+2*r,0)+2*spacing
        const cy=bottom-radii[2]-26
        let x=right-total-10
        text(o.sizeLabel||'规模',x+total/2,cy-radii[2]-28,22,soft,'center',400,total)
        for(const [i,r] of radii.entries()){
          x+=r
          dot(x,cy,r,theme==='paper'?'#eaeee9':'#121a25',axis,1.1)
          text(pretty(refs[i]),x,cy,18,ink,'center',500,r*2-3)
          x+=r+spacing
        }
      }else{
        refs.forEach((v,i)=>{
          const x=L+W*(.29+i*.24)
          const r=size*Math.sqrt(v/peak)
          const y=h-(tall?153:108)
          dot(x,y,r,theme==='paper'?'#eaeee9':'#121a25',axis,1.3)
          text(pretty(v),x+r+7,y,20,ink,'left',500,W*.19-r-22)
        })
        text(o.sizeLabel||'规模',L,h-(tall?153:108),20,soft,'left',500,W*.21)
      }
    }
    const foot=h-(tall?58:31)
    text(project.source,L,foot,history?20:18,soft,'left',400,W-149)
    text('Eco GEO',R,foot,25,ink,'right',700,135)
  }
}
