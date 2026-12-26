import {prepareNetwork} from './networks.mjs'
import {editorialRace} from './race.mjs'

// One clock and one drawing path for browser preview, server and Actions.
// Layout is expressed in units per 1000 px of the shorter canvas dimension.
const themes = {
  midnight: ['#101B2B','#F5F8FF','#A3B4C9','#29394D','#5DE0C0','#FFBA71','#8EB7FF','#ED94B0','#B4AEFE','#CCE881','#69D1FA','#F79479','#B5C9CE','#F0D578','#87C69D','#C68BC9'],
  forest: ['#0D302C','#F6FAEE','#B0CFC0','#295049','#BCE984','#FFCE77','#6DE2C7','#FF9877','#93CDFF','#E1A4EA','#D7C78A','#FFDEB8','#6FCDA8','#9DABE3','#97BD95','#F48B9A'],
  paper: ['#FAF8F1','#192833','#556572','#DFE3DF','#007D6E','#BF641D','#3C67B5','#BD4163','#825ABE','#748C24','#2783AA','#D45737','#778C94','#AD8217','#498555','#8B457A']
}
const clamp = x => Math.max(0,Math.min(1,x))
const mix = (a,b,t) => a+(b-a)*t
const ease = x => x*x*(3-2*x)
const unique = a => Array.from(new Set(a))
const total = rows => rows.reduce((sum,r)=>sum+r.value,0)
function format(v) {
  if (v === 0) return '0'
  if (Math.abs(v) >= 1e14 || Math.abs(v)<.001) return v.toExponential(1)
  const [unit,tag] = Math.abs(v)>=1e8 ? [1e8,'亿'] : Math.abs(v)>=1e4 ? [1e4,'万'] : [1,'']
  return Number((v/unit).toPrecision(4))+tag
}
function extent(a,base=false) {
  let min=Math.min(...a), max=Math.max(...a)
  if (base) {min=Math.min(0,min);max=Math.max(0,max)}
  const pad=(max-min || Math.abs(max) || 1)*.09
  return [base && min===0?0:min-pad, base && max===0 && min<0?0:max+pad]
}
function ticks(lo,hi,n=5) {
  const step=(hi-lo)/n, unit=10**Math.floor(Math.log10(step))
  const spacing=unit*([1,2,2.5,5,10].find(v=>v>=step/unit)||10)
  return Array.from({length:n+2},(_,i)=>(Math.ceil(lo/spacing)+i)*spacing).filter(x=>x<=hi)
}

export function createRenderer(project) {
  const {templateId:id,data,options:o={},theme='midnight'}=project
  if(id==='ranked-bars'||(id==='vertical-bars'&&!o.ordered))return editorialRace(project)
  const [bg,ink,muted,grid,...palette]=themes[theme]||themes.midnight
  const grouped=new Map()
  for(const row of data) {
    const key=String(row.time??'')
    if(!grouped.has(key)) grouped.set(key,[])
    grouped.get(key).push(row)
  }
  const times=[...grouped.keys()], periods=[...grouped.values()], last=times.length-1
  const names=unique(data.map(d=>d.entity))
  const colors=new Map(names.map((k,i)=>[k,palette[i%palette.length]]))
  const color=k=>colors.get(k)||palette[0]
  const num=v=>(o.valuePrefix||'')+format(v)+(o.valueSuffix||'')
  const curve=id==='curve-trails', scatter=id==='scatter-trails'
  const stack=id==='stacked-area', area=id==='area-overlap'
  const network=['flow-network','force-clusters'].includes(id) ? prepareNetwork(project,periods) : null
  const key=r=>curve?r.x:r.entity
  const maps=periods.map(rows=>new Map(rows.map(r=>[key(r),r])))
  const sums=periods.map(total)
  const ranks=periods.map(rows=>o.ordered?rows:[...rows].sort((a,b)=>b.value-a.value))
  const n=Math.min(o.topN||names.length, Math.max(...periods.map(d=>d.length)))
  const maxSize=Math.max(1,...data.map(r=>r.size??1))
  const [y0,y1]=extent(stack ? o.normalize?[0,100]:sums : data.map(d=>(curve||scatter)?d.y:d.value),area||stack)
  const [x0,x1]=extent(data.map(d=>d.x??0))
  return (ctx,progress) => {
    const {width,height}=ctx.canvas, scale=Math.min(width,height)/1000
    const w=width/scale,h=height/scale
    const L=w*.056,R=w-L,T=h*.237,B=h*.848,W=R-L,H=B-T
    const p=clamp(progress), phase=clamp((p-.035)/.895), cursor=phase*last
    const i=Math.floor(cursor), j=Math.min(last,i+1), u=cursor-i
    const t=last>24?u:mix(u,ease(u),.64)
    const stamp=times[Math.round(cursor)]
    ctx.save()
    ctx.scale(scale,scale)
    function box(x,y,a,b,c,r=0){
      ctx.fillStyle=c
      if(!r) return ctx.fillRect(x,y,a,b)
      ctx.beginPath();ctx.roundRect(x,y,a,b,Math.min(r,a/2,b/2));ctx.fill()
    }
    function circle(x,y,r,c){
      ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,Math.max(0,r),0,2*Math.PI);ctx.fill()
    }
    function path(points,c,size=2,fill=false){
      if(!points.length)return
      ctx.beginPath()
      for(const [x,y] of points)ctx.lineTo(x,y)
      if(fill){ctx.fillStyle=c;ctx.closePath();ctx.fill()}
      else{ctx.strokeStyle=c;ctx.lineWidth=size;ctx.stroke()}
    }
    function text(s,x,y,size,c=ink,align='left',weight=400,max=Infinity){
      if(!max||max<=0)return
      ctx.font=weight+' '+size+'px "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif'
      ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=c
      let str=String(s)
      if(max!==Infinity && ctx.measureText(str).width>max*1.23){
        const chars=Array.from(str)
        let a=0,b=chars.length
        while(a<b){
          const m=Math.ceil((a+b)/2)
          if(ctx.measureText(chars.slice(0,m).join('')+'…').width>max)b=m-1
          else a=m
        }
        str=chars.slice(0,a).join('')+'…'
      }
      if(max===Infinity)ctx.fillText(str,x,y)
      else ctx.fillText(str,x,y,max)
    }
    ctx.lineCap='round';ctx.lineJoin='round'
    box(0,0,w,h,bg)
    const top=h*.098
    const titleWidth=W*(stamp?.length ? .684:1)
    const fontMax=w>1200?57:49
    ctx.font='700 '+fontMax+'px "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif'
    const titleSize=Math.min(fontMax,Math.max(31,fontMax*titleWidth/Math.max(1,ctx.measureText(project.title).width)))
    if(titleSize===31&&ctx.measureText(project.title).width*31/fontMax>titleWidth*1.2){
      const chars=Array.from(project.title)
      const mid=Math.ceil(chars.length/2)
      text(chars.slice(0,mid).join(''),L,top-23,31,ink,'left',700,titleWidth)
      text(chars.slice(mid).join(''),L,top+13,31,ink,'left',700,titleWidth)
    }else text(project.title,L,top,titleSize,ink,'left',700,titleWidth)
    text(project.subtitle||'',L,top+61,28,muted,'left',400,W*(stamp?.length ? .7:1))
    if(stamp)text(stamp,R,top+21,stamp.length<=4?95:62,palette[0],'right',700,W*.285)
    box(L,h*.91,W,2,grid)
    box(L,h*.91,W*p,3,palette[0])
    text(project.source||'',L,h*.952,23,muted,'left',400,W-200)
    for(let k=0;k<3;k++)box(R-143+k*10,h*.952+10-(k+1)*8,6,(k+1)*8,palette[0],2)
    text('Eco GEO',R,h*.952,24,ink,'right',700,107)
    function current(k,prop) {
      const a=maps[i].get(k)?.[prop], b=maps[j].get(k)?.[prop]
      return mix(a??b,b??a,t)
    }
    function alpha(k){return mix(+maps[i].has(k),+maps[j].has(k),t)}
    function bars(vertical){
      const a=ranks[i].slice(0,n), b=ranks[j].slice(0,n)
      const order=rows=>new Map(rows.map((r,k)=>[r.entity,k]))
      const A=order(a),C=order(b)
      const list=unique([...A.keys(),...C.keys()]).map(k=>{
        const x=A.get(k), y=C.get(k)
        return {k,rank:mix(x??n,y??n,t),opacity:mix(+(x!=null),+(y!=null),t),v:current(k,'value')}
      })
      const grow=last?1:ease(clamp(phase*1.8))
      const bounds=rows=>extent(rows.map(d=>d.value),true)
      const before=bounds(a), after=bounds(b)
      const [lo,hi]=before.map((v,k)=>mix(v,after[k],t))
      const left=L+W*.18+(lo<0?70:0), right=R-98
      const pos=v=>mix(vertical?B:left,vertical?T+38:right,(v-lo)/(hi-lo))
      const zero=pos(0),step=(vertical?W-72:H)/n
      for(const val of ticks(lo,hi,vertical?5:4)){
        const s=pos(val)
        if(vertical){box(L+72,s,W-72,1.6,grid);text(format(val),L+58,s,22,muted,'right',400,63)}
        else{box(s,T,1.6,H,grid);text(format(val),s,T-20,22,muted,'center',400,96)}
      }
      for(const {k,v,rank,opacity} of list.sort((a,b)=>a.v-b.v)){
        const c=color(k), r=rank+.5
        const z=pos(v*grow),length=Math.abs(z-zero)
        const distance=Math.min(1,...list.filter(d=>d.k!==k && d.v>=v && d.opacity>=opacity &&
          (d.v>v || names.indexOf(d.k)<names.indexOf(k))).map(d=>Math.abs(d.rank-rank)))
        ctx.globalAlpha=opacity*ease(clamp((distance-.08)/.56))
        if(vertical){
          const x=L+72+r*step, bw=Math.min(145,step*.66)
          if(length)box(x-bw/2,z,bw,length,c,6)
          text(num(v*grow),x,z-25,28,ink,'center',700,step*.95)
          text(k,x,B+31,26,muted,'center',400,step*.95)
        }else{
          const y=T+r*step,bh=Math.min(103,step*.62,step*Math.max(.22,distance-.10))
          if(length)box(Math.min(z,zero),y-bh/2,length,bh,c,6)
          text(k,left-(lo<0?86:22),y,32,ink,'right',700,W*.17)
          text(num(v*grow),z+(v<0?-13:13),y,30,ink,v<0?'right':'left',700,v<0?62:90)
        }
      }
      ctx.globalAlpha=1
    }
    function donut(){
      const vals=names.map(k=>current(k,'value')),sum=vals.reduce((a,b)=>a+b,0)
      const r=Math.min(W*.254,H*.39),cx=L+W*.266,cy=T+H/2
      let start=-Math.PI/2
      const spacing=Math.min(H/names.length,86)
      const max=vals.indexOf(Math.max(...vals))
      const pct=v=>(v/sum*100).toFixed(1)+'%'
      names.forEach((name,k)=>{
        const angle=vals[k]/sum*2*Math.PI*(last?1:ease(clamp(phase*1.5)))
        ctx.lineCap='butt';ctx.beginPath()
        ctx.arc(cx,cy,r*.81,start,start+Math.max(0,angle-Math.min(.013,angle*.06)))
        ctx.strokeStyle=color(name);ctx.lineWidth=r*.36;ctx.stroke()
        start+=angle
        const x=L+W*.58,y=cy+(k-(names.length-1)/2)*spacing
        circle(x,y,10,color(name));text(name,x+24,y,28,ink,'left',400,R-x-151)
        text(pct(vals[k]),R,y,30,color(name),'right',700,117)
      })
      text(names[max],cx,cy-33,29,muted,'center',400,r*1.1)
      text(pct(vals[max]),cx,cy+24,54,ink,'center',700,r*1.08)
    }
    function plot(){
      const xy=scatter||curve
      const a=L+94,b=R-(xy?42:W*.226),top=T+(xy?42:5),bot=B-31
      const X=x=>mix(a,b,xy?(x-x0)/(x1-x0):x/Math.max(1,last))
      const Y=y=>mix(bot,top,(y-y0)/(y1-y0))
      const tick=(v,x)=>text(v,x,bot+35,23,muted,'center',400,xy?95:130)
      for(const d of ticks(y0,y1)){
        box(a,Y(d),b-a,d===0?3:1.6,grid)
        text(o.normalize?format(d)+'%':format(d),a-17,Y(d),24,muted,'right',400,80)
      }
      if(xy){
        for(const d of ticks(x0,x1)){
          box(X(d),top,1.6,bot-top,grid);tick(format(d),X(d))
        }
        text(o.yLabel||'',L,T-9,23,muted,'left',400,W*.54)
        text(o.xLabel||'',R,T-9,23,muted,'right',400,W*.44)
      }else{
        const count=Math.max(1,Math.min(last,Math.floor((b-a)/155)))
        for(let k=0;k<=count;k++){
          const s=Math.round(last*k/count)
          tick(times[s],X(s))
        }
      }
      if(scatter){
        const used=[]
        for(const k of unique([...maps[i].keys(),...maps[j].keys()])){
          const x=X(current(k,'x')),y=Y(current(k,'y')),c=color(k)
          const size=current(k,'size')
          const r=(isNaN(size)?16:Math.sqrt(size/maxSize)*40)*(last?1:ease(clamp(phase*2)))
          const points=[[x,y]]
          if(names.length<=120)for(let s=i;s>=Math.max(i-12,0);s--){
            const d=maps[s].get(k)
            if(!d)break
            points.push([X(d.x),Y(d.y)])
          }
          ctx.globalAlpha=alpha(k)
          path(points,c+'A0',4)
          for(const [px,py] of points.slice(1))circle(px,py,4,c)
          if(r>0){circle(x,y,r,c);circle(x,y,Math.max(0,r-3),bg+'38')}
          const lx=Math.max(L+80,Math.min(R-80,x)),ly=y-r-23<top-12?y+r+23:y-r-23
          if(names.length<=30 && !used.some(([px,py])=>Math.abs(px-lx)<130&&Math.abs(py-ly)<34)){
            text(k,lx,ly,24,ink,'center',700,146);used.push([lx,ly])
          }
        }
        ctx.globalAlpha=1
        return
      }
      if(curve){
        const points=rows=>[...rows].sort((a,b)=>a.x-b.x).map(d=>[X(d.x),Y(d.y)])
        for(let k=Math.max(0,i-(o.historyCount||5)+1);k<=i;k++){
          ctx.globalAlpha=clamp((6-i+k-t)/7)*.54
          path(points(periods[k]),palette[2],4)
        }
        ctx.globalAlpha=1
        const rows=periods[t<.5?i:j].map(d=>({x:d.x,y:current(d.x,'y')}))
        const pts=points(rows)
        ctx.save();ctx.beginPath();ctx.rect(a-12,top-15,last?b-a+24:(b-a+24)*ease(clamp(phase*1.5)),bot-top+30);ctx.clip()
        path(pts,palette[0],7)
        for(const [x,y] of pts){circle(x,y,9,palette[0]);circle(x,y,4,bg)}
        ctx.restore()
        return
      }
      const end=X(i+t),labels=[],acc=new Float64Array(j+1)
      box(end,top,1.5,bot-top,muted+'60')
      for(const k of names){
        const c=color(k)
        let hi=[],lo=[],tip
        function flush(){
          if(!hi.length)return
          if(stack||area)path([...hi,...lo.reverse()],c+(stack?'B8':'31'),0,true)
          path(hi,c,stack?3:6)
          if(hi.length===1) circle(...hi[0],5,c)
          hi=[];lo=[]
        }
        for(let s=0;s<=j;s++){
          const entry=maps[s].get(k)
          if(!entry || (s>i && !maps[i].has(k))){flush();continue}
          const val=z=>maps[z].get(k).value*(o.normalize?100/sums[z]:1)
          const value=s>i?mix(val(i),val(j),t):val(s)
          const x=s>i?end:X(s), base=acc[s]
          if(stack)acc[s]+=value
          hi.push([x,Y(base+value)]);lo.push([x,Y(base)])
          if(s>=i)tip={k,c,x,y:Y(base+(stack?value/2:value)),value}
        }
        flush()
        if(tip)labels.push(tip)
      }
      labels.sort((a,b)=>a.y-b.y)
      const gap=Math.min(63,(bot-top)/Math.max(1,labels.length-1))
      let bottom=top
      labels.forEach((d,k)=>{
        d.ly=Math.min(bot-gap*(labels.length-k-1),Math.max(bottom,d.y))
        bottom=d.ly+gap
      })
      for(const d of labels){
        path([[d.x,d.y],[d.x+14,d.y],[d.x+35,d.ly]],d.c+'99',2)
        circle(d.x,d.y,9,d.c);circle(d.x,d.y,4,bg)
        text(d.k,d.x+42,d.ly-13,24,d.c,'left',700,R-d.x-42)
        text(o.normalize?format(d.value)+'%':num(d.value),d.x+42,d.ly+14,23,ink,'left',700,R-d.x-42)
      }
    }
    if(network)network(ctx,{i,j,t,p,L,R,T,B,ink,muted,grid,palette,text,num,circle,box})
    else if(id==='ranked-bars'||id==='vertical-bars')bars(id==='vertical-bars')
    else if(id==='donut-race')donut()
    else plot()
    ctx.restore()
  }
}
