import {clusterLayout} from './cluster-layout.mjs'

// High-contrast solid pigments keep touching discs legible on a phone.
// Four leading hues stay in the same region order as the dual-axis view.
const pigments={
  midnight:['#ff5878','#19d9e6','#ffdc3d','#9ce34b','#b497ff','#ff974a','#76baff','#ff98cd','#56edb7','#d4b78e','#c9dcff','#f49977'],
  forest:['#ff9678','#64e3e3','#ffe56a','#b3e975','#c6b4ff','#ffb4cf','#8acfff','#e6d4b3','#9bedc1','#ffbc74','#bad3eb','#ef9ce4'],
  paper:['#be1d47','#00717e','#8b5500','#396d17','#65369a','#a43b17','#244f9f','#962c67','#006759','#785731','#414784','#9b3d30']
}
const mix=(a,b,t)=>a+(b-a)*t
const clamp=t=>Math.max(0,Math.min(t,1))
function tint(c,d,t){
  if(!t)return c
  if(t>=1)return d
  const channel=i=>Math.round(mix(parseInt(c.slice(i,i+2),16),parseInt(d.slice(i,i+2),16),t))
  return 'rgb('+[1,3,5].map(channel).join(',')+')'
}
function number(n,o){
  const [factor,unit]=n>=1e8?[1e8,'亿']:n>=1e4?[1e4,'万']:[1,'']
  const body=n&&n<.001||n>=1e15?n.toExponential(1):Number((n/factor).toPrecision(3)).toLocaleString('en-US',{maximumSignificantDigits:3})+unit
  return (o.valuePrefix||'')+body+(o.valueSuffix||'')
}

export function clusters(project){
  const {options:o={},theme='midnight'}=project
  const colors=pigments[theme]||pigments.midnight
  const inside=theme==='paper'?'#ffffff':'#0a1015'
  const focus=o.focusEntity
  const additive=o.clusterStat!=='count'&&o.valueSuffix!=='%'
  const num=n=>number(n,o)
  let model,lastSize
  return (ctx,p,s)=>{
    const {L,R,W,h,tall,wide,text,rect,soft,ink,bg}=s
    const top=tall?257:168,bottom=h-(tall?261:173),height=bottom-top
    const size=[W,height].join('/')
    if(lastSize!==size){
      model=clusterLayout(project,W,height);lastSize=size
    }
    const {time,nodes,sums,counts}=model.at(p)
    const total=sums.reduce((a,b)=>a+b,0)
    const count=counts.reduce((a,b)=>a+b,0)
    const {groups}=model
    const ratio=g=>additive&&total?sums[g]/total:counts[g]/count
    const stampWidth=time?W*(wide?.22:.26):0
    text(project.title,L,tall?96:62,wide?62:52,ink,'left',700,W-stampWidth)
    text(project.subtitle,L,tall?171:122,tall||wide?29:23,soft,'left',400,W-((time?.length||0)>5?stampWidth:0))
    if(time)text(time,R,tall?99:61,time.length<=4?73:47,ink,'right',700,stampWidth-12)

    for(const cell of groups){
      const {id:g,name,x,y,head,w}=cell
      const cy=top+y+head*.39,cx=L+x,space=w*.90
      const size=Math.min(head*.51,wide?36:tall?35:30,space/5.5)
      const value=additive?num(sums[g]):counts[g]+' 个'
      const span=Math.min(space*.54,size*(.85+Array.from(name).length))
      const vspan=Math.min(space-span-8,size*(.65+.58*Array.from(value).length))
      const divide=cx+(span-vspan)/2
      text(name,divide-8,cy,size,colors[g],'right',700,span)
      text(value,divide+8,cy,size*.93,ink,'left',500,vspan)
    }

    // Draw all outlines first, then text. Never switch off all names at
    // a density threshold. Label visibility is local to the disc.
    const fixed=model.clock.knots.length===1
    const labels=[]
    const moving=nodes.some(d=>d.mix>0&&d.mix<1)
    for(const d of nodes){
      const x=L+d.x,y=top+d.y
      const entrance=fixed?1-.45*(1-clamp((p*project.duration-(d.id%7)*.025)/.64))**3:1
      const r=d.r*entrance
      if(r<.24)continue
      const color=tint(colors[d.from],colors[d.to],clamp((d.mix-.25)*2))
      const active=focus===d.name
      const alpha=focus&&!active?.40:1
      ctx.globalAlpha=alpha
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)
      ctx.fillStyle=color;ctx.fill()
      ctx.lineWidth=Math.min(1.55,r*.14)
      ctx.strokeStyle=bg;ctx.stroke()
      if(active){
        ctx.beginPath();ctx.arc(x,y,Math.max(7,r+3),0,Math.PI*2)
        ctx.strokeStyle=ink;ctx.lineWidth=2.5;ctx.stroke()
      }
      const visible=clamp((r-21)/8)
      if(visible>0)labels.push({...d,x,y,r,alpha:alpha*visible})
    }
    for(const d of labels){
      const {x,y,r,name,value}=d
      const font=Math.min(wide?33:tall?32:29,r*.53)
      const both=clamp((r-44)/12)
      const travel=moving&&d.mix>0&&d.mix<1
      const clear=travel||!moving?1:clamp(Math.min(1,...nodes.filter(v=>v.mix>0&&v.mix<1)
        .map(v=>(Math.hypot(x-L-v.x,y-top-v.y)-r-v.r+4)/8)))
      ctx.globalAlpha=d.alpha*clear
      text(name,x,y-font*.46*both,font,inside,'center',700,r*1.72)
      if(both){
        ctx.globalAlpha*=both
        text(num(value),x,y+font*.67,font*.76,inside,'center',500,r*1.57)
      }
    }
    ctx.globalAlpha=1
    const band=bottom+(tall?60:37)
    const focusNode=focus&&nodes.find(d=>d.name===focus)
    const measure=o.sizeLabel||'数值'
    const headline=focusNode?focusNode.name+'  '+num(focusNode.value):
      additive?'合计  '+num(total):count+' 个对象'
    text(headline,L,band,tall?36:29,ink,'left',700,W*.55)
    text('面积 · '+measure,R,band,tall?29:23,soft,'right',500,W*.41)
    if(o.narrate!==false){
      let x=L
      for(const g of groups){
        const length=W*ratio(g.id)
        if(length>0)rect(x,band+(tall?51:33),Math.max(.1,length-2),tall?14:10,colors[g.id])
        x+=length
      }
    }
    const foot=h-(tall?64:38)
    text(project.source,L,foot,tall?23:19,soft,'left',400,W-158)
    text('Eco GEO',R,foot,tall?32:25,ink,'right',700,142)
  }
}
