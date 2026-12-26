import {clusterLayout} from './cluster-layout.mjs'

// High-contrast solid pigments keep touching discs legible on a phone.
// Four leading hues stay in the same region order as the dual-axis view.
const pigments={
  midnight:['#ff5878','#19d9e6','#ffdc3d','#9ce34b','#b497ff','#ff974a','#76baff','#ff98cd','#56edb7','#d4b78e','#c9dcff','#f49977'],
  forest:['#ff9678','#64e3e3','#ffe56a','#b3e975','#c6b4ff','#ffb4cf','#8acfff','#e6d4b3','#9bedc1','#ffbc74','#bad3eb','#ef9ce4'],
  paper:['#be1d47','#00717e','#8b5500','#396d17','#65369a','#a43b17','#244f9f','#962c67','#006759','#785731','#414784','#9b3d30']
}
const clamp=t=>Math.max(0,Math.min(t,1))
const shortNames=new Map([['印度尼西亚','印尼'],['孟加拉国','孟加拉'],['阿拉伯联合酋长国','阿联酋'],['沙特阿拉伯','沙特']])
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
  const population=/^(人口|总人口|人口数|population|pop)$/i.test(o.sizeLabel||'')
  const additive=o.clusterStat!=='count'&&o.valueSuffix!=='%'
  const num=n=>number(n,o)
  let model,lastSize
  return (ctx,p,s)=>{
    const {L,R,W,h,tall,wide,text,rect,soft,ink}=s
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
    const stampWidth=time?W*(wide ? .22 : .26):0
    text(project.title,L,tall?96:62,wide?62:52,ink,'left',700,W-stampWidth)
    text(project.subtitle,L,tall?171:122,tall||wide?29:23,soft,'left',400,W-((time?.length||0)>5?stampWidth:0))
    if(time)text(time,R,tall?99:61,time.length<=4?73:47,ink,'right',700,stampWidth-12)

    const travellers=nodes.filter(d=>d.mix>0&&d.mix<1)
    for(const cell of groups){
      const {id:g,name,x,titleY,head,w}=cell
      const cy=top+titleY,cx=L+x,space=w*.90
      const size=Math.min(head*.51,wide?36:tall?35:30,space/5.5)
      const value=additive?num(sums[g]):counts[g]+' 个'
      const span=Math.min(space*.52,size*(.12+Array.from(name).length))
      const vspan=Math.min(space-span-12,size*4.1)
      const divide=cx+(span-vspan)/2
      // Dense simultaneous transfers can close every route. Let a heading
      // yield briefly instead of letting letters touch the moving disc.
      for(const d of travellers){
        const dx=Math.max(0,Math.abs(x-d.x)-(span+vspan+16)/2)
        const dy=Math.max(0,Math.abs(titleY-d.y)-size*.62)
        ctx.globalAlpha=Math.min(ctx.globalAlpha,clamp((Math.hypot(dx,dy)-d.r-1)/12))
      }
      text(name,divide-8,cy,size,colors[g],'right',700,span)
      text(value,divide+8,cy,size*.93,ink,'left',500,vspan)
      ctx.globalAlpha=1
    }

    // Draw all outlines first, then text. Never switch off all names at
    // a density threshold. Label visibility is local to the disc.
    const fixed=model.clock.knots.length===1
    const labels=[]
    for(const d of nodes){
      const x=L+d.x,y=top+d.y
      const entrance=fixed?1-.45*(1-clamp((p*project.duration-(d.id%7)*.025)/.64))**3:1
      const r=d.r*entrance
      if(r<.24)continue
      const color=colors[d.mix>=.83?d.to:d.from]
      const active=focus===d.name
      const alpha=focus&&!active ? .40 : 1
      ctx.globalAlpha=alpha
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)
      // A fine edge separates neighbouring marks without inventing a
      // bright halo or a directional light source on these flat circles.
      ctx.globalAlpha=alpha*(r<24 ? .76+.19*r/24 : .95)
      ctx.fillStyle=color;ctx.fill()
      ctx.globalAlpha=alpha
      ctx.lineWidth=Math.min(1.45,r*.18)
      ctx.strokeStyle=theme==='paper'?color:'#ffffff9a';ctx.stroke()
      if(d.mix>0&&d.mix<.83){
        // An advancing rim picks up the destination hue before arrival.
        ctx.strokeStyle=colors[d.to];ctx.lineWidth=Math.min(5,r*.1)
        ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+2*Math.PI*d.mix/.83)
        ctx.stroke()
      }
      if(active){
        ctx.beginPath();ctx.arc(x,y,Math.max(7,r+3),0,Math.PI*2)
        ctx.strokeStyle=ink;ctx.lineWidth=2.5;ctx.stroke()
      }
      const label=population?shortNames.get(d.name)||d.name:d.name
      const length=Array.from(label).reduce((n,k)=>n+(/[\x00-\x7f]/.test(k) ? .62 : 1),0)
      if((!focus||active)&&r>=Math.max(25,length*9.6))
        labels.push({...d,x,y,r,label,length})
    }
    for(const d of labels){
      const {x,y,r,label,length,value}=d
      const font=Math.min(wide?38:tall?36:34,Math.max(17,r*.58),r*1.64/length)
      const str=num(value)
      const both=r>=46&&str.length*font*.48<=r*1.55
      ctx.globalAlpha=1
      text(label,x,y-(both?font*.46:0),font,inside,'center',700,r*1.72)
      if(both)text(str,x,y+font*.67,font*.76,inside,'center',500,r*1.57)
    }
    ctx.globalAlpha=1
    const band=bottom+(tall?60:37)
    const focusNode=focus&&nodes.find(d=>d.name===focus)
    const measure=o.sizeLabel||'数值'
    const headline=focusNode?focusNode.name+'  '+num(focusNode.value):
      additive?(population?'样本合计  ':'合计  ')+num(total):count+' 个对象'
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
