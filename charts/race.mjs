import {raceClock} from './race-clock.mjs'
import {vehicle} from './vehicle.mjs'

const palettes = {
  midnight: {bg:'#030506', ink:'#fcfcfa', soft:'#c3cdcf', grid:'#414b4d', bar:'#33949c', hero:'#efb847', dark:'#052329'},
  paper:    {bg:'#fbf9f3', ink:'#171d22', soft:'#43525a', grid:'#ccd1cc', bar:'#47848a', hero:'#db762b', dark:'#112425'},
  forest:   {bg:'#08251f', ink:'#fffdf0', soft:'#c9d8cd', grid:'#45645c', bar:'#388c78', hero:'#edc466', dark:'#0e2d26'}
}
const mix=(a,b,t)=>a+(b-a)*t
const clamp=x=>Math.max(0,Math.min(1,x))
const family='"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif'
const sorted=rows=>[...rows].sort((a,b)=>b.value-a.value)
const digits=n=>n===0 ? 0 : Math.max(0,Math.min(5,2-Math.floor(Math.log10(Math.abs(n)))))
const formatters=Array.from({length:6},(_,maximumFractionDigits)=>new Intl.NumberFormat('en-US',{maximumFractionDigits}))
function amount(v,d=0){
  if(!v)return '0'
  const n=Math.abs(v)
  if(n>=1e13||n<1e-5)return v.toExponential(1)
  if(n>=1e8)return formatters[2].format(v/1e8)+'亿'
  if(n>=1e6)return formatters[1].format(v/1e4)+'万'
  return formatters[n<1?Math.max(d,digits(n)):d].format(v)
}
const leading=rows=>rows.reduce((lead,d)=>d.value>lead.value?d:lead)

export function raceStory(project,clock=raceClock(project)){
  const {frames,times}=clock, {options:o={}}=project
  const end=leading(frames.at(-1)).entity
  const hero=o.focusEntity||end
  const facts=frames.map((rows,k)=>{
    const current=rows.find(row=>row.entity===hero)
    if(!current)return null
    const value=current.value
    const rank=1+rows.filter(d=>d.value>value).length
    const tied=rows.some(d=>d.entity!==hero&&d.value===value)
    const runner=sorted(rows.filter(d=>d.entity!==hero))[0]
    return {rank,tied,value,time:times[k],runner}
  })
  return {hero,facts}
}
function intervals(lo,hi,count){
  const step=(hi-lo)/count
  const mag=10**Math.floor(Math.log10(step))
  const unit=([1,2,2.5,5,10].find(d=>d>=step/mag)||10)*mag
  return Array.from({length:count+2},(_,k)=>(Math.ceil(lo/unit)+k)*unit)
    .filter(v=>v<=hi*1.00001)
}
// Labels use the displayed precision, while bars still follow continuous values.
// A rounded tie must not announce a winner.
export function clearPosition(rows, subject, format){
  if(!subject||subject.opacity<.9)return false
  return !rows.some(row=>row!==subject && row.opacity>.4 &&
    (Math.abs(subject.rank-row.rank)<.61 || format(row.value)===format(subject.value)))
}

export function editorialRace(project){
  const {options:o={},data,templateId,theme='midnight'}=project
  const clock=raceClock(project)
  const {n,entities,frames,times}=clock
  const {hero,facts}=raceStory(project,clock)
  const vehicleMode=o.marker==='car'
  const vertical=templateId==='vertical-bars'
  const colors=palettes[theme]||palettes.midnight
  const {bg,ink,soft,grid,bar,dark}=colors
  const accent=theme==='paper'?'#a84d0d':colors.hero
  const index=new Map(entities.map((k,i)=>[k,i]))
  const maxAbs=Math.max(...data.map(d=>Math.abs(d.value)))
  const precision=Math.min(5,Math.max(maxAbs<10?1:0,
    ...data.map(d=>((String(d.value).split('.')[1]||'').length))))
  const num=(v,dp=precision)=>(o.valuePrefix||'')+amount(v,dp)+(o.valueSuffix||'')
  const extrema=frames.map(rows=>{
    const visible=sorted(rows).slice(0,n)
    return [Math.min(0,...visible.map(d=>d.value)),Math.max(0,...visible.map(d=>d.value))]
  })
  const hasNegative=extrema.some(a=>a[0]<0)
  const staticData=times.length===1
  const firstWin=facts.findIndex(f=>f?.rank===1&&!f.tied)
  const tag=(o.unit||'').trim()
  function caption(k){
    const f=facts[k]
    if(!f||staticData||!f.runner||hero.length>26)return ''
    const stamp=f.time+( /^\d{4}$/.test(f.time)?' 年':'')
    const prefix=stamp+'  '
    const prev=facts[k-1]
    if(k===facts.length-1&&f.rank===1&&!f.tied){
      const difference=f.value-f.runner.value
      const delta=o.valueSuffix==='%'?amount(difference,Math.max(1,precision))+' 个百分点':num(difference)+tag
      return prefix+hero+'领先'+f.runner.entity+' '+delta
    }
    if(f.tied)return prefix+hero+'并列第 '+f.rank+' 名'
    if(k===firstWin&&k>0&&facts.slice(0,k).every(Boolean))return prefix+hero+'首次升至榜首'
    if(prev&&prev.rank!==f.rank)return prefix+hero+(prev.rank>f.rank?'升至':'回到')+'第 '+f.rank+' 名'
    return prefix+hero+'位列第 '+f.rank+' 名'
  }
  const titles=facts.map((_,i)=>caption(i))
  return function draw(ctx,p){
    const {width,height}=ctx.canvas,scale=Math.min(width,height)/1000
    const w=width/scale,h=height/scale,wide=w>1150,tall=h>1150
    const L=w*.057,R=w-L,W=R-L
    const {rows,t,index:i,next:j}=clock.at(p)
    // Show both endpoints while interpolating: no fabricated annual observation.
    const between=t>0&&i!==j
    const timeTitle=between&&times[i].length<=7 && times[j].length<=7
      ? times[i]+' – '+times[j] : times[i]
    const moving=!staticData&&t>0&&t<1
    const reveal=staticData?1-(1-clamp(p/.64))**3:1
    const high=mix(extrema[i][1],extrema[j][1],t)
    const low=mix(extrema[i][0],extrema[j][0],t)
    const lo=Math.min(low,...rows.map(r=>r.value),0)
    const hi=Math.max(high,...rows.map(r=>r.value),0)
    const span=hi-lo||1
    const byPriority=[...rows].sort((a,b)=>
      Number(a.entity===hero)-Number(b.entity===hero) || a.opacity-b.opacity || a.value-b.value)
    ctx.save();ctx.scale(scale,scale)
    function rect(x,y,width,height,color){
      ctx.fillStyle=color;ctx.fillRect(x,y,width,height)
    }
    function font(size,weight){ctx.font=weight+' '+size+'px '+family}
    function text(value,x,y,size,color=ink,align='left',weight=400,max=W){
      if(!value||max<=0)return
      let s=String(value)
      font(size,weight)
      const length=ctx.measureText(s).width
      if(length>max){
        font(Math.max(size*.72,size*max/length),weight)
        if(length*.72>max*1.1){
          const chars=Array.from(s)
          s=chars.slice(0,Math.max(1,Math.floor(chars.length*max/(length*.72))-1)).join('')+'…'
        }
      }
      ctx.textBaseline='middle';ctx.textAlign=align;ctx.fillStyle=color
      ctx.fillText(s,x,y,max)
    }
    function rule(x,y,x2,y2,solid=false){
      ctx.save()
      ctx.beginPath();ctx.lineWidth=solid?1.8:1.25
      ctx.setLineDash(solid?[]:[3,5]);ctx.strokeStyle=solid?soft:grid
      ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();ctx.restore()
    }
    function fillBar(x,y,bw,bh,focus){
      if(bw<=0||bh<=0)return
      rect(x,y,bw,bh,focus?colors.hero:bar)
      if(focus)rect(x,y,bw,Math.min(bh,2),'#ffffff50')
    }
    rect(0,0,w,h,bg)
    const top=tall?147:85
    const sub=top+(tall?112:86)
    const base=tall?h-240:h-151
    const title=project.title
    const titleSize=wide?65:55
    font(titleSize,700)
    if(ctx.measureText(title).width>W*1.48){
      const chars=Array.from(title),mid=Math.ceil(chars.length/2)
      text(chars.slice(0,mid).join(''),L,top-23,38,ink,'left',700)
      text(chars.slice(mid).join(''),L,top+21,38,ink,'left',700)
    }else text(title,L,top,titleSize,ink,'left',700)
    text(project.subtitle,L,sub,wide?32:29,soft,'left',400,W*(timeTitle ? .67 : 1))
    text(timeTitle,R,sub-4,timeTitle.length>8?38:wide?60:51,ink,'right',700,W*.315)
    const integral=precision===0
    function label(v){
      return num(v,integral&&moving&&maxAbs<25?1:precision)
    }
    function renderRows(callback){
      for(const [k,row] of byPriority.entries()){
        const focus=row.entity===hero
        const distance=Math.min(1,...byPriority.slice(k+1).map(other=>Math.abs(row.rank-other.rank)))
        const behind=clamp((.78-distance)/.45)
        ctx.save()
        ctx.globalAlpha=row.opacity*(1-.36*behind)
        callback(row,focus,behind)
        ctx.restore()
      }
    }
    if(vertical){
      const x0=L+(wide?112:78),dx=(R-x0)/n
      const bw=Math.min(dx*.80,wide?228:148)
      const carWidth=Math.min(dx*.95,wide?248:179)
      const carHeight=vehicleMode?carWidth*.41:0
      const limit=sub+(tall?170:103)+carHeight
      const y=value=>base-(base-limit)*value/span
      for(const val of intervals(0,span,5)){
        const py=y(val)
        if(val!==0)rule(x0,py,R,py)
        text(amount(val,Math.min(5,precision+1)),x0-14,py,24,soft,'right',400,x0-L-16)
      }
      rule(x0,limit,x0,base,true);rule(x0,base,R,base,true)
      ctx.save()
      ctx.beginPath();ctx.rect(x0,sub+16,R-x0+6,base-sub+50);ctx.clip()
      const secondary=[]
      renderRows((row,focus,behind)=>{
        const {entity,value,rank}=row
        const center=x0+dx*(rank+.5)
        const v=value*reveal
        const py=y(v)
        fillBar(center-bw/2,py,bw,base-py,focus)
        const short=Array.from(entity).length<=4
        if(behind>.32){
          secondary.push({entity,center,alpha:clamp(behind*2)})
        }else if(short&&base-py>84){
          const fs=Math.min(36,bw*.34,(base-py-23)/Math.max(1,Array.from(entity).length))
          const chars=Array.from(entity)
          chars.forEach((ch,k)=>text(ch,center,base-23-fs*.45-(chars.length-k-1)*fs*1.14,fs,focus?dark:'#ffffff','center',700,bw*.9))
        }else if(base-py>138){
          ctx.save();ctx.translate(center,base-17);ctx.rotate(-Math.PI/2)
          text(entity,0,0,Math.min(29,bw*.44),focus?dark:'#ffffff','left',700,base-py-33)
          ctx.restore()
        }else text(entity,center,base+25,23,focus?accent:ink,'center',600,dx*.94)
        if(vehicleMode)vehicle(ctx,index.get(entity),center,py,carWidth,focus)
        // Let the trailing number travel above the passing car's label.
        // Never concatenate two figures into a single spurious value.
        const raise=behind*Math.min(43,dx*.5)
        text(label(v),center,py-carHeight-23-raise,Math.min(33,dx*.31),
          focus?accent:ink,'center',focus?700:400,dx*.89)
      })
      for(const {center,entity,alpha} of secondary){
        ctx.globalAlpha=alpha
        text(entity,center,base+24,23,soft,'center',700,dx*.95)
      }
      ctx.restore()
    }else{
      const upper=sub+(tall?136:94)
      const step=(base-upper)/n
      const carWidth=vehicleMode?Math.min(step*1.68,wide?211:131):0
      const nameRoom=vehicleMode?Math.min(140,W*.12):W*.164
      const valueRoom=Math.min(170,Math.max(99,28+num(maxAbs).length*17))
      const start=L+nameRoom+carWidth+(hasNegative?valueRoom:0)
      const end=R-valueRoom
      const pos=v=>start+(end-start)*(v-lo)/span
      const zero=pos(0)
      for(const val of intervals(lo,hi||(!lo?1:0),wide?7:5)){
        const px=pos(val)
        if(val!==0)rule(px,upper,px,base)
        text(amount(val,Math.min(5,precision+1)),px,upper-27,23,soft,'center',400,98)
      }
      rule(zero,upper,zero,base,true)
      ctx.save();ctx.beginPath();ctx.rect(L-6,upper-1,W+13,base-upper+3);ctx.clip()
      // Keep a separate label rail above and below the crossing. Only the
      // bars overlap: neither a number nor an identity vanishes behind a bar.
      const anchors=new Map()
      const ordered=[...rows].sort((a,b)=>a.rank-b.rank)
      for(const [k,row] of ordered.entries()){
        const prev=ordered[k-1],next=ordered[k+1]
        const crowdAbove=prev?Math.max(0,.57-(row.rank-prev.rank)):0
        const crowdBelow=next?Math.max(0,.57-(next.rank-row.rank)):0
        anchors.set(row,row.rank+.5*(crowdAbove-crowdBelow))
      }
      renderRows((row,focus,behind)=>{
        const {entity,rank}=row
        const value=row.value*reveal
        const py=upper+step*(rank+.5)
        const labelY=upper+step*(anchors.get(row)+.5)
        const height=Math.min(tall?111:79,step*.64)
        const x=pos(value)
        fillBar(Math.min(zero,x),py-height/2,Math.abs(x-zero),height,focus)
        ctx.globalAlpha=row.opacity
        if(vehicleMode)vehicle(ctx,index.get(entity),L+carWidth*.5,labelY+carWidth*.16,carWidth,focus)
        text(entity,L+carWidth+nameRoom-17,labelY,Math.min(34,step*.5),focus?accent:ink,'right',focus?700:400,nameRoom-24)
        text(label(value),x+(value<0?-12:12),labelY,Math.min(33,step*.49),focus?accent:ink,value<0?'right':'left',focus?700:400,valueRoom-12)
      })
      ctx.restore()
    }
    // Never hold a rank caption against a contradictory on-screen position.
    const current=rows.find(r=>r.entity===hero)
    const rank=current&&Math.round(current.rank)+1
    let note=titles[i]
    if(between&&facts[i]&&facts[j]&&facts[i].rank!==facts[j].rank){
      const clear=clearPosition(rows,current,label)
      if(clear&&facts[j].rank===rank&&j!==facts.length-1)note=titles[j]
      else if(!clear||facts[i].rank!==rank)note=hero+'   '+num(facts[i].value)+tag+'  →  '+num(facts[j].value)+tag
    }
    if(p>.06&&p<.90&&times.length>project.duration*2)note=''
    const foot=tall?h-163:h-83
    if(note){
      ctx.save()
      text(note,L,foot,wide?32:28,accent,'left',700,W-144)
      ctx.restore()
    }
    text(project.source,L,!staticData?foot+41:foot+16,23,soft,'left',400,W-150)
    text('Eco GEO',R,foot+20,28,ink,'right',700,133)
    ctx.restore()
  }
}
