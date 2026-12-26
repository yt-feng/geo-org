import {editionArtist} from './readings.mjs'
import {editionStory} from './story.mjs'
import {editions,prepare,interpolate,filmReason} from './edition.mjs'
import {check,num,f} from './ink.mjs'

const clamp=n=>Math.max(0,Math.min(1,n))
const ease=v=>{const t=clamp(v);return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const colors={
  midnight:['#070b10','#fbfcfd','#bac4ce','#283441','#54e1c2','#ff796c','#6bbcff','#ffce60','#b99dff','#aff279','#ff86bd','#91acbf'],
  paper:['#faf9f5','#10272e','#50616b','#d6dfe1','#007b6a','#cc4e38','#366bad','#ad7410','#8158ad','#518341','#b44175','#586f89'],
  forest:['#092b27','#fbfff4','#bad4cc','#35504b','#bce987','#ff9a71','#66d8fb','#ffcf69','#b8adfc','#53e0c1','#fa90b1','#9ebbc1']
}
function pen(ctx,theme){
  const [bg,ink,muted,grid,...c]=colors[theme]||colors.midnight
  function text(value,x,y,size=23,color=ink,anchor='start',weight=400,width=1080){
    if(width<=0||size<=0)return
    let str=String(value??'').replace(/\s+/g,' ')
    const font=px=>{ctx.font=(weight>=550?'700 ':'400 ')+px+'px "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif'}
    font(size)
    const measure=s=>ctx.measureText(s).width
    // Fit short numbers exactly; shorten long labels instead of squeezing glyphs flat.
    if(measure(str)>width){
      font(Math.max(size*.78,size*width/measure(str)))
      if(measure(str)>width&&str.length>6){
        let lo=0,hi=str.length
        while(lo+1<hi){
          const mid=(lo+hi)>>1
          if(measure(str.slice(0,mid)+'…')<width)lo=mid
          else hi=mid
        }
        str=str.slice(0,lo)+'…'
      }
    }
    ctx.fillStyle=color
    ctx.textBaseline='middle'
    ctx.textAlign=anchor==='middle'?'center':anchor==='end'?'right':'left'
    ctx.fillText(str,x,y,width)
  }
  function paint(fill,stroke,width){
    if(fill&&fill!=='none'){ctx.fillStyle=fill;ctx.fill()}
    if(stroke&&stroke!=='none'&&width>0){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  function line(x,y,u,v,color=grid,width=1,dash=''){
    ctx.beginPath()
    if(dash)ctx.setLineDash(String(dash).split(/[ ,]+/).map(Number))
    ctx.moveTo(x,y);ctx.lineTo(u,v)
    paint(null,color,width)
    if(dash)ctx.setLineDash([])
  }
  function circle(x,y,r,fill,stroke='none',width=1){
    if(r<=0)return
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
    paint(fill,stroke,width)
  }
  function rect(x,y,w,h,fill,rx=0){
    if(!w||!h)return
    ctx.fillStyle=fill
    if(!rx){ctx.fillRect(x,y,w,h);return}
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,Math.min(Math.abs(w)/2,Math.abs(h)/2,rx))
    ctx.fill()
  }
  function arc(x,y,r,R,a,b,fill){
    if(R<=0||a===b)return
    ctx.beginPath()
    a-=Math.PI/2;b-=Math.PI/2
    ctx.arc(x,y,R,a,b,b<a)
    if(r>0)ctx.arc(x,y,r,b,a,b>a)
    else ctx.lineTo(x,y)
    ctx.closePath()
    paint(fill)
  }
  // The same small set of absolute path commands on the web and in Skia.
  function path(d,fill='none',stroke='none',width=1){
    const args=d.match(/[MLHVZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
    ctx.beginPath()
    let x=0,y=0
    for(let i=0;i<args.length;){
      const op=args[i++]
      if(op==='Z'){ctx.closePath();continue}
      if(op!=='V')x=+args[i++]
      if(op!=='H')y=+args[i++]
      if(op==='M')ctx.moveTo(x,y)
      else ctx.lineTo(x,y)
    }
    paint(fill,stroke,width)
  }
  function alpha(n,fn){
    if(n<=0)return
    ctx.save()
    ctx.globalAlpha*=clamp(n)
    fn()
    ctx.restore()
  }
  return {ctx,check,num,f,pct:v=>f(v*100)+'%',mix,ease,clamp,alpha,text,line,rect,circle,arc,path,bg,ink,muted,grid,c}
}

// The title and chart have stable anchors. A portrait uses the extra space
// for reading exact observations, not a horizontally squeezed 16:9 canvas.
function ledger(g,head,rows,t){
  const visible=rows.length<=6?rows.slice():rows.slice(Math.round(t*(rows.length-6)),Math.round(t*(rows.length-6))+6)
  const dx=1080/head.length
  const start=1420
  ;[head,...visible].forEach((row,i)=>{
    const y=start+i*76
    g.line(60,y+37,1140,y+37,g.grid,2)
    row.forEach((cell,j)=>{
      g.text(cell,j?60+(j+1)*dx:60,y,i?29:25,i?g.ink:g.muted,j?'end':'start',i?500:400,dx-16)
    })
  })
}
function score(g,wide,tall,[name,value,detail],color=g.c[0]){
  if(wide){
    g.line(933,140,933,567,g.grid,1)
    g.text(name,965,245,23,g.ink,'start',600,193)
    g.text(value,965,312,52,color,'start',700,196)
    const chunks=String(detail).includes('，变化 ')?String(detail).split('，'):
      String(detail).match(/.{1,10}/gu)||[]
    chunks.slice(0,5).forEach((part,i)=>g.text(part,965,376+i*30,19,g.muted,'start',400,193))
  }else{
    const y=tall?1190:965
    g.line(60,y-91,1140,y-91,g.grid,1.6)
    g.text(name,60,y-10,32,g.ink,'start',650,650)
    g.text(detail,60,y+51,26,g.muted,'start',400,677)
    g.text(value,1140,y+12,72,color,'end',700,370)
  }
}
function drawTitle(g,title,x,y,width,font){
  const s=String(title).trim()
  if(s.length>Math.floor(width/font)){
    const stop=s.search(/[，。；：！？]/)
    const split=stop>=4&&stop<width/font?stop+1:Math.min(Math.floor(width/font),Math.ceil(s.length/2))
    g.text(s.slice(0,split),x,y,font,g.ink,'start',700,width)
    g.text(s.slice(split),x,y+font*1.19,font,g.ink,'start',700,width)
  }else g.text(s,x,y,font,g.ink,'start',700,width)
}
function plate(g,project,t,frame,wide,tall){
  const {muted,ink,grid,c}=g
  const name=project.title||t.name
  const desc=project.subtitle||filmReason(t)
  const pad=wide?44:60,right=1200-pad
  if(wide)g.text(name,pad,46,35,ink,'start',700,810)
  else drawTitle(g,name,pad,tall?136:66,1080,tall?66:51)
  const y=wide?94:tall?360:192
  const flag=frame.time||t.name
  g.text(desc,pad,y,wide?20:tall?32:26,muted,'start',400,wide?764:709)
  g.text(flag,right,y,wide?23:tall?44:32,frame.time?c[0]:ink,'end',650,wide?306:350)
  g.line(pad,y+(wide?19:34),right,y+(wide?19:34),grid,1.5)
}

export function editionRenderer(project){
  const template=editions.get(project.templateId)
  const {head,frames}=prepare(template,project.data)
  const artist=editionArtist(template.id)
  const story=editionStory(project,{head,frames})
  const series=frames.length>1
  const bounds=series&&['priority','matrix'].includes(template.id)?head.map((_,j)=>{
    if(!j)return null
    const vs=frames.flatMap(frame=>frame.rows.map(r=>num(r[j])))
    return [Math.min(...vs),Math.max(...vs)]
  }):null
  const draw=(ctx,progress)=>{
    ctx.save()
    const W=ctx.canvas.width,H=ctx.canvas.height
    const h=H*1200/W,wide=h<900,tall=h>1500,pad=wide?44:60
    ctx.scale(W/1200,W/1200)
    const g=pen(ctx,project.theme)
    ctx.fillStyle=g.bg;ctx.fillRect(0,0,1200,h)
    ctx.lineJoin='round'
    const {t,event,alpha,focus:storyFocus,next}=story.at(progress)
    const frame=interpolate(template,frames,t)
    plate(g,project,template,frame,wide,tall)
    let info
    const focus=(name,value,detail='')=>{info=[name,value,detail]}
    ctx.save()
    ctx.translate(pad,wide?127:tall?500:260)
    if(wide)ctx.scale(860/1080,860/1080)
    artist({...g,t,series,frames,bounds,head,rows:frame.rows,id:template.id,w:1080,h:560,focus,storyFocus})
    ctx.restore()
    const hue=bounds&&storyFocus!=null?g.c[storyFocus%g.c.length]:g.c[0]
    if(next&&bounds){
      const v=frame.rows[next.row][next.col]
      const value=/[%％]$/.test(v)?g.pct(num(v)):f(num(v))
      score(g,wide,tall,[next.name+' · '+next.metric,value,frame.time.includes('→')?'两期之间的插值':'原始观测'],hue)
    }else if(event){
      const note=[event.name+' · '+event.metric+event.verb,event.current,event.detail]
      g.alpha(.68+.32*alpha,()=>score(g,wide,tall,note,hue))
    }else if(info)score(g,wide,tall,info)
    if(tall){
      const point=Math.floor(t*(frames.length-1)+1e-9)
      const actual=frames[point]
      if(series)g.text(actual.time+' · 原始观测',60,1340,25,g.c[0],'start',600,1050)
      ledger(g,head,actual.rows,t)
    }
    const track=h-(wide?60:101),end=1200-pad
    g.line(pad,track,end,track,g.grid,4)
    g.line(pad,track,mix(pad,end,progress),track,g.c[0],4)
    for(const {p} of story.list)
      g.circle(mix(pad,end,p),track,wide?4:6,p<=progress?g.c[0]:g.muted,g.bg,2)
    const footer=track+(wide?29:48)
    g.text(project.source,pad,footer,wide?16:22,g.muted,'start',400,884)
    g.text('Eco GEO',end,footer,wide?19:26,g.ink,'end',700,146)
    ctx.restore()
  }
  draw.story=story
  return draw
}
